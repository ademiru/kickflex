import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";
import { api } from "../api/commands";
import { on } from "../api/events";
import type { Clip, GrabTarget, GrabUpdate } from "../api/types";
import { t } from "../lib/i18n";
import { arrayOf, isNum, isObj, isStr, load, save } from "../lib/storage";
import { createStore, useStore } from "../lib/store";
import { player, video, type Source } from "./player";
import { prefs } from "./prefs";
import { toast, toastError } from "./toasts";

export type Grab = Omit<GrabUpdate, "state"> & {
  kind: GrabTarget["kind"];
  clipId?: string;
  slug: string;
  title: string;
  /** Seconds after which a recording ends by itself. */
  limit?: number;
  state: "running" | "paused" | "finishing" | "done" | "failed";
};

export const isActive = (g: Grab) => g.state === "running" || g.state === "paused" || g.state === "finishing";
export const fileSize = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1).replace(".", t(".", ","))} GB` : `${Math.round(b / 1e6)} MB`);

const isSaved = (v: unknown): v is Grab => isObj(v) && isNum(v.id) && isStr(v.path) && isStr(v.title) && isStr(v.slug) && isNum(v.bytes) && isNum(v.seconds) && v.state === "done";
/** What was saved stays in the list after a restart. */
export const grabs = createStore({ list: load<Grab[]>("grabs", [], arrayOf(isSaved)) });
let nextId = Date.now() % 1_000_000;

const patch = (id: number, p: Partial<Grab>) =>
  grabs.set((s) => ({ list: s.list.map((g) => (g.id === id ? { ...g, ...p } : g)) }));

export const reveal = (path: string) =>
  void revealItemInDir(path).catch(() => toast(t("Couldn’t open folder", "Klasör açılamadı")));

export const openFile = (path: string) =>
  void openPath(path).catch(() => toast(t("Couldn’t open the file. It may have been moved.", "Dosya açılamadı. Taşınmış olabilir.")));

export function initGrabs(): () => void {
  return on("grab:update", (u) => {
    const g = grabs.get().list.find((x) => x.id === u.id);
    if (!g) return;
    if (u.state === "cancelled") {
      grabs.set((s) => ({ list: s.list.filter((item) => item.id !== u.id) }));
      toast(t("Clip download cancelled", "Klip indirme iptal edildi"));
      return;
    }
    const paused = g.state === "paused" && u.state === "running";
    if (u.state === "done") window.setTimeout(() => save("grabs", grabs.get().list.filter((x) => x.state === "done" && x.path).slice(0, 20)));
    patch(u.id, { ...u, path: u.path ?? g.path, state: paused ? "paused" : u.state });
    if (u.state === "done" && u.path) {
      const path = u.path;
      toast(
        g.kind === "live" ? t("Recording saved", "Kayıt kaydedildi") : t("Download complete", "İndirme tamamlandı"),
        { label: t("Watch", "İzle"), run: () => openFile(path) },
        8000,
      );
    } else if (u.state === "failed") {
      toast(g.kind === "live" ? t("Couldn’t record stream", "Yayın kaydedilemedi") : t("Download failed", "İndirilemedi"));
    }
  });
}

const pad = (n: number) => String(n).padStart(2, "0");
const stamp = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}`;

async function start(target: GrabTarget, slug: string, name: string, title: string, when: string) {
  const id = ++nextId;
  const item: Grab = { id, kind: target.kind, slug, title, state: "running", bytes: 0, seconds: 0, total: null, path: null };
  if (target.kind === "clip") item.clipId = target.id;
  if (target.kind === "live" && target.limit) item.limit = target.limit;
  grabs.set((s) => ({ list: [item, ...s.list.filter((g, i) => i < 29 || isActive(g))] }));
  try {
    await api.grabStart(id, target, [name, title, when], target.kind === "live" ? prefs.get().recordHeight || null : null);
    toast(target.kind === "live" ? t("Recording stream", "Yayın kaydediliyor") : t("Downloading", "İndiriliyor"));
  } catch (e) {
    patch(id, { state: "failed" });
    toastError(e, t("Couldn’t start", "Başlatılamadı"));
  }
}

export const recordingOf = (list: Grab[], slug: string | undefined) =>
  list.find((g) => g.kind === "live" && g.slug === slug && (g.state === "running" || g.state === "paused"));

export function toggleRecording(source: Source) {
  if (source.kind !== "live") return;
  const running = recordingOf(grabs.get().list, source.channel.slug);
  if (running) stopGrab(running.id);
  else void start({ kind: "live", slug: source.channel.slug, lead: prefs.get().recordLead ? 20 : 0, limit: prefs.get().recordLimit || null }, source.channel.slug, source.channel.name, source.live.title, stamp());
}

export function downloadClip(clip: Clip) {
  if (grabs.get().list.some((g) => g.clipId === clip.id && (g.state === "running" || g.state === "paused"))) return;
  void start({ kind: "clip", id: clip.id }, clip.channelSlug, clip.channelSlug, clip.title, stamp(new Date(clip.createdAt)));
}

export function download(source: Extract<Source, { kind: "vod" }>, range?: [number, number]) {
  const { channel, vod } = source;
  const target: GrabTarget = { kind: "vod", channelId: channel.id, id: vod.id, ...(range ? { range } : {}) };
  void start(target, channel.slug, channel.name, vod.title, stamp(new Date(vod.startedAt)));
}

export const stopGrab = (id: number) => void api.grabControl(id, "stop").catch((e) => toastError(e));

export function pauseGrab(id: number, paused: boolean) {
  patch(id, { state: paused ? "paused" : "running" });
  void api.grabControl(id, paused ? "pause" : "resume").catch((e) => toastError(e));
}

export function clearFinished() {
  grabs.set((s) => ({ list: s.list.filter(isActive) }));
  save("grabs", []);
}

export const useGrabs = () => useStore(grabs, (s) => s.list);

// ---------------------------------------------------------------- screenshots

async function frame(): Promise<Blob | null> {
  if (!player.get().source || !video.videoWidth) return null;
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d")?.drawImage(video, 0, 0);
  return new Promise((done) => canvas.toBlob(done, "image/png"));
}

export async function saveScreenshot() {
  const slug = player.get().source?.channel.slug;
  const png = await frame();
  if (!png || !slug) return;
  try {
    const path = await api.screenshotSave(`${slug} - ${stamp()}.${pad(new Date().getSeconds())}`, await png.arrayBuffer());
    toast(t("Screenshot saved", "Ekran görüntüsü kaydedildi"), { label: t("Show", "Göster"), run: () => reveal(path) });
  } catch (e) {
    toastError(e, t("Couldn’t save screenshot", "Ekran görüntüsü kaydedilemedi"));
  }
}

export async function copyScreenshot() {
  const png = await frame();
  if (!png) return;
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    toast(t("Screenshot copied", "Ekran görüntüsü kopyalandı"));
  } catch {
    toast(t("Couldn’t copy to clipboard", "Panoya kopyalanamadı"));
  }
}
