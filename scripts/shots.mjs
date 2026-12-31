/*
 * Takes the pictures the README and the website show, from the real app.
 *
 *   npm run tauri -- build --debug --no-bundle --config <file with {"identifier":"com.kicik.shots"}>
 *   node scripts/shots.mjs <channel> <second,third,fourth> [names]
 *
 * The other identifier keeps the copy away from the installed app: its own settings, no account.
 * Four copies work side by side, each with a profile of its own. PNGs land in target/shots; `python scripts/shots.py` fits them into docs/images and site/shots.
 */
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "target", "shots");
const [main = "gmhikaru", others = "", only = ""] = process.argv.slice(2);
const slugs = [main, ...others.split(",").filter(Boolean)];
const { version } = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));

const refs = await Promise.all(slugs.map(async (slug) => {
  const c = await fetch(`https://kick.com/api/v2/channels/${slug}`, { headers: { "User-Agent": "Mozilla/5.0" } }).then((r) => r.json());
  return { slug: c.slug, name: c.user.username, avatar: c.user.profile_pic ?? null };
}));
await mkdir(OUT, { recursive: true });

/** One copy of the app: takes the named pictures in one language. */
async function studio(language, names, PORT) {
  const app = spawn(join(ROOT, "target", "debug", "rustykick.exe"), [], {
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT} --autoplay-policy=no-user-gesture-required --mute-audio`, WEBVIEW2_USER_DATA_FOLDER: join(ROOT, "target", `shots-profile-${PORT}`) },
    stdio: "ignore",
  });
  process.on("exit", () => app.kill());

  let page;
  for (let i = 0; i < 60 && !page; i++) {
    await sleep(0.5);
    const list = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).catch(() => []);
    page = list.find((t) => t.type === "page" && t.url.includes("tauri.localhost"));
  }
  if (!page) throw new Error("the app did not open its debugging port");

  await sleep(3);
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (socket.onopen = r));
  const waiting = new Map();
  let id = 0;
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  };
  const send = (method, params = {}) =>
    new Promise((ok, no) => {
      waiting.set(++id, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result)));
      socket.send(JSON.stringify({ id, method, params }));
    });
  const run = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };

  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1.5, mobile: false });
  const mouse = (x, y) => send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  const key = async (k, code, vk) => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk });
  };
  /** Opens one page of the app from scratch with these settings. */
  async function open(route, settings, wait) {
    const all = {
      kickDefault: true, seenVersion: version, holiday: false, theme: "kick", sidebarCompact: false, chatOpen: true, podcast: false, zoom: 1,
      volume: 0.8, muted: false, chatGifters: true, ...settings, updateTabs: { version, routes: [route], active: 0 },
    };
    await run(`localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(all)})) localStorage.setItem("kicik." + k, JSON.stringify(v));`);
    await send("Page.reload");
    await mouse(720, 5);
    await sleep(wait);
  }
  async function shoot(name) {
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    await writeFile(join(OUT, `${name}.png`), Buffer.from(data, "base64"));
    console.log(name);
  }
  const click = (selector) => run(`document.querySelector(${JSON.stringify(selector)})?.click() ?? "missing"`);
  const channel = { name: "channel", slug: main };
  const quiet = [["irl", "IRL"], ["just-chatting", "Just Chatting"], ["slots", "Slots & Casino"]].map(([slug, name]) => ({ slug, name }));
  const home = (extra) => (language) => open({ name: "home" }, { language, hiddenCategories: quiet, ...extra }, 14);
  const shots = {
    watch: async (l) => { await open(channel, { language: l }, 15); await mouse(560, 300); await sleep(0.8); },
    home: home({}),
    oled: home({ theme: "oled" }),
    rust: home({ theme: "rust" }),
    noel: home({ theme: "noel", holiday: true }),
    streamer: async (l) => {
      await open(channel, {
        language: l, streamerCards: true, chatGifters: false,
        deck: [{ w: 46, panels: [{ id: "chat", h: 100 }] }, { w: 54, panels: [{ id: "video", h: 56 }, { id: "stats", h: 44 }] }],
      }, 9);
      await click(`button[aria-label="${l === "tr" ? "Yayıncı modu" : "Streamer mode"}"]`);
      await sleep(3);
      // The desk's own picture waits for its play button.
      await click(l === "tr" ? '[aria-label="Oynat"]' : '[aria-label="Play"]');
      await sleep(30);
    },
    multiview: (l) => open({ name: "multi" }, { language: l, multi: refs.slice(0, 4), sidebarCompact: true }, 18),
    theater: async (l) => { await open(channel, { language: l }, 10); await key("t", "KeyT", 84); await sleep(3); await mouse(500, 420); await mouse(520, 430); await sleep(0.6); },
    podcast: (l) => open(channel, { language: l, podcast: true }, 13),
    profile: (l) => open({ name: "profile", slug: main }, { language: l }, 13),
  };
  for (const name of names) {
    await shots[name](language);
    await shoot(`${name}.${language}`);
  }
  socket.close();
  app.kill();
}

const halves = [["watch", "home", "oled", "rust", "noel"], ["streamer", "multiview", "theater", "podcast", "profile"]]
  .map((half) => half.filter((name) => !only || only.split(",").includes(name))).filter((half) => half.length);
await Promise.all(["en", "tr"].flatMap((language, i) => halves.map((names, j) => studio(language, names, 9333 + i * 2 + j))));
process.exit();
