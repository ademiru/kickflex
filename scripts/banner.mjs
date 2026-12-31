/*
 * Draws the README's pictures with the website's own room (site/scene.js) and letters (site/pixel.woff2's source).
 *
 *   node scripts/banner.mjs     raw frames in target/banner, then scripts/banner.py packs them
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url)), OUT = `${ROOT}target/banner`;
const Scene = new Function(`${readFileSync(`${ROOT}site/scene.js`, "utf8")}; return Scene;`)();
const W = 320, H = 113;
const canvas = { getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) };
mkdirSync(OUT, { recursive: true });

for (const language of ["en", "tr"]) {
  const room = new Scene(canvas), frames = [];
  room.turkish = language === "tr";
  room.resize(W, H);
  // The neon is already warm: the first frame is also the still picture.
  room.tick = 20;
  for (const [stage, beats] of [[0, 14], [1, 26], [2, 26], [3, 26], [4, 26], [5, 44]]) {
    room.go(stage);
    for (let i = 0; i < beats; i++) {
      room.advance();
      frames.push(Buffer.from(new Uint8Array(room.image.data.buffer)));
    }
  }
  writeFileSync(`${OUT}/${language}.rgba`, Buffer.concat(frames));
}
process.exit(spawnSync("python", [`${ROOT}scripts/banner.py`, `${W}`, `${H}`], { stdio: "inherit" }).status);
