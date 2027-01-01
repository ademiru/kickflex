import type { ChatModes } from "../api/types";

/** One press against a wave of bots: slows the chat and lets in only those who followed a while ago. */
export type Step = { mode: "slow" | "followers"; on: boolean; value: number | null };
export const SLOW_S = 10;
export const FOLLOWED_MIN = 10;

/** What has to change, and how to put it back. Rules already stricter stay as they are. */
export function raise(modes: ChatModes): { up: Step[]; down: Step[] } {
  const up: Step[] = [];
  const down: Step[] = [];
  const weigh = (mode: Step["mode"], now: number | null, want: number) => {
    if (now !== null && now >= want) return;
    up.push({ mode, on: true, value: want });
    down.push({ mode, on: now !== null, value: now });
  };
  weigh("slow", modes.slow, SLOW_S);
  weigh("followers", modes.followersOnly, FOLLOWED_MIN);
  return { up, down };
}

/** Taken down, it leaves alone what somebody changed meanwhile. */
export const lower = (down: readonly Step[], modes: ChatModes) =>
  down.filter((s) => (s.mode === "slow" ? modes.slow === SLOW_S : modes.followersOnly === FOLLOWED_MIN));
