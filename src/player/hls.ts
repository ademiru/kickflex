import type * as HlsJs from "hls.js";

export type HlsModule = typeof HlsJs;

let pending: Promise<HlsModule> | undefined;

/** Share the first download across players and previews, but allow a fresh attempt after failure. */
export function loadHls() {
  if (!pending) {
    pending = import("hls.js");
    pending.catch(() => { pending = undefined; });
  }
  return pending;
}
