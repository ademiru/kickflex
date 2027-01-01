import { api } from "../api/commands";
import type { Channel } from "../api/types";
import { fetchQuery, invalidate } from "../lib/query";
import { loadHls } from "../player/hls";
import { refreshRef } from "./library";
import { noteChannel } from "./live";

/** Long enough to tell a pause from a pointer passing by. */
const DWELL_MS = 120;
const FRESH_MS = 45_000;
/** Kick just refused: guesses wait, so that what is really asked for gets through. */
const REST_MS = 60_000;

export const readChannel = (slug: string): Promise<Channel> => api.channelGet(slug).then((c) => {
  noteChannel(c);
  refreshRef(c);
  return c;
});

let restUntil = 0;

function warm(slug: string) {
  void import("../pages/Channel").catch(() => {});
  void loadHls().catch(() => {});
  if (Date.now() < restUntil) return;
  const key = `channel:${slug}`;
  fetchQuery(key, () => readChannel(slug), FRESH_MS).catch(() => {
    restUntil = Date.now() + REST_MS;
    // A guess that failed must not greet whoever opens the page.
    invalidate(key);
  });
}

/** Gets a channel ready while the pointer rests on it or presses it: anything with `data-warm` holds its slug. */
export function initWarm(): () => void {
  let timer: number | undefined;
  let over: string | undefined;
  const at = (e: PointerEvent) => (e.target instanceof Element ? e.target.closest<HTMLElement>("[data-warm]")?.dataset.warm : undefined);
  const move = (e: PointerEvent) => {
    const slug = e.pointerType === "mouse" && !e.buttons ? at(e) : undefined;
    if (slug === over) return;
    over = slug;
    window.clearTimeout(timer);
    if (slug) timer = window.setTimeout(warm, DWELL_MS, slug);
  };
  const press = (e: PointerEvent) => {
    const slug = e.button === 0 ? at(e) : undefined;
    if (!slug) return;
    window.clearTimeout(timer);
    warm(slug);
  };
  document.addEventListener("pointerover", move, { passive: true });
  document.addEventListener("pointerdown", press, { passive: true });
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("pointerover", move);
    document.removeEventListener("pointerdown", press);
  };
}
