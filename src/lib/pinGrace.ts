import type { PinRoom, Vod } from "../api/types";

/** What unpinning costs: a broadcast within its days stays until they end, an older one goes within hours. */
export function graceText(room: PinRoom | undefined, vod: Vod, now = Date.now()) {
  const ends = vod.expiresAt ? Date.parse(vod.expiresAt) : NaN;
  if (!Number.isFinite(ends)) return null;
  if (ends > now) return { until: ends };
  return { hours: Math.max(1, Math.round((room?.graceMinutes ?? 60) / 60)) };
}
