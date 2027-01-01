import { createStore } from "../lib/store.ts";
import type { Totals } from "./chatEvents.ts";

/** What the streamer set out to reach this session. Gifted subs count toward subs. */
export const GOALS = ["follows", "subs", "kicks"] as const;
export type Goal = { kind: (typeof GOALS)[number]; target: number };
export const MAX_GOAL = 1_000_000;

export const isGoal = (v: unknown): v is Goal | null => {
  if (v === null) return true;
  const g = v as Goal;
  return typeof v === "object" && GOALS.includes(g.kind) && Number.isInteger(g.target) && g.target > 0 && g.target <= MAX_GOAL;
};
export const reached = (t: Totals, kind: Goal["kind"]) => (kind === "subs" ? t.subs + t.gifts : t[kind]);

/** Viewer counts of one broadcast since streamer mode opened on it. In memory only. */
export type Sample = { at: number; n: number };
type Audience = { live: number | null; samples: readonly Sample[] };
const MAX = 720;
const GAP = 30_000;
const NONE: Audience = { live: null, samples: [] };
export const audience = createStore<Audience>(NONE);

/** Another broadcast starts over. The count of a channel already looked at isn't a new reading. */
export function sampled(s: Audience, live: number, n: number, at: number): Audience {
  const samples = s.live === live ? s.samples : [];
  const last = samples[samples.length - 1];
  if (last && at - last.at < GAP) return s;
  return { live, samples: [...samples, { at, n }].slice(-MAX) };
}
export const sample = (live: number, n: number) => audience.set((s) => sampled(s, live, n, Date.now()));

export function summary(samples: readonly Sample[]) {
  if (!samples.length) return null;
  const counts = samples.map((s) => s.n);
  return { peak: Math.max(...counts), average: Math.round(counts.reduce((a, b) => a + b, 0) / counts.length) };
}

/** Whole minutes only: the running one would always look like a drop. */
export const lastMinutes = (minutes: readonly number[], since: number, now: number, n: number) => {
  const running = Math.floor((now - since) / 60_000);
  return Array.from({ length: n }, (_, i) => minutes[running - n + i] ?? 0);
};
