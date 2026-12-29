// Builds the browser extension into extension/dist and tells Chrome and Edge where its host is.
// Also packs target/KickFlex-Uzanti.zip for other computers, where Kur.exe is the host and registers itself.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "dist");
const exe = join(dist, "host", "KickFlexLink.exe");

await build({
  configFile: false,
  logLevel: "warn",
  build: {
    outDir: dist,
    emptyOutDir: false,
    copyPublicDir: false,
    minify: false,
    lib: { entry: join(here, "background.js"), formats: ["es"], fileName: () => "background.js" },
  },
});
const parts = ["manifest.json", "_locales", "icons"];
for (const part of parts) cpSync(join(here, part), join(dist, part), { recursive: true });

mkdirSync(dirname(exe), { recursive: true });
execFileSync(join(process.env.SystemRoot, "Microsoft.NET/Framework64/v4.0.30319/csc.exe"), [
  "/nologo", "/optimize+", "/target:winexe", `/win32icon:${resolve(here, "../src-tauri/icons/kickflex.ico")}`,
  `/out:${exe}`, resolve(here, "host/Host.cs"),
], { stdio: "inherit" });
execFileSync(exe, ["--register"]);

const target = resolve(here, "../target");
const pack = join(target, "KickFlex-Uzanti");
rmSync(pack, { recursive: true, force: true });
for (const part of [...parts, "background.js"]) cpSync(join(dist, part), join(pack, "uzanti", part), { recursive: true });
cpSync(exe, join(pack, "Kur.exe"));
rmSync(`${pack}.zip`, { force: true });
execFileSync(join(process.env.SystemRoot, "System32/tar.exe"), ["-a", "-c", "-f", `${pack}.zip`, "-C", target, "KickFlex-Uzanti"]);
rmSync(pack, { recursive: true });
console.log(`Load this folder: ${dist}\nFor other computers: ${pack}.zip`);
