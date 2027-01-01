/** A question put to the chat, written as one sentence: "Which map? Dust, Mirage, Nuke". */
export type AskKind = "poll" | "prediction";
export type Ask = { title: string; options: string[] };

/** What Kick takes, in characters and seconds. */
export const LIMITS = {
  poll: { title: [2, 64], option: [2, 64], options: [2, 6], seconds: [30, 60, 120, 300] },
  prediction: { title: [1, 40], option: [1, 15], options: [2, 2], seconds: [60, 300, 600, 1800] },
} as const;

const length = (s: string) => [...s].length;

/** The question ends at its "?" or ":". Without options it is a yes or no question. */
export function parseAsk(text: string, yesNo: readonly [string, string]): Ask {
  const line = text.replace(/\s+/g, " ").trim();
  const at = line.search(/[?:]/);
  const title = (at < 0 ? line : line.slice(0, line[at] === "?" ? at + 1 : at)).trim();
  const rest = at < 0 ? "" : line.slice(at + 1).replace(/^[?:!\s]+/, "");
  const seen = new Set<string>();
  const options = rest.split(/\s*(?:[,;/|]|\s(?:ya da|veya|or)\s)\s*/i).filter((o) => {
    const key = o.toLowerCase();
    return o && !seen.has(key) && seen.add(key);
  });
  return { title, options: options.length || !title ? options : [...yesNo] };
}

/** A whole question typed or pasted into one line, options included; otherwise nothing to take apart. */
export function splitAsk(text: string): Ask | null {
  const at = text.search(/[?:]/);
  if (at < 0) return null;
  const ask = parseAsk(text, ["", ""]);
  return ask.options.length > 1 && ask.options[0] ? ask : null;
}

/** What the form holds, without its empty lines. */
export const tidy = (a: Ask): Ask => {
  const clean = (s: string) => s.replace(/\s+/g, " ").trim();
  return { title: clean(a.title), options: a.options.map(clean).filter(Boolean) };
};

type Timed = { title: string; endsAt: string; options: readonly { label: string }[] };
/** Kick's polls have no id, and each answer counts its end anew, a second or two apart. */
export const samePoll = (a: Timed, b: Timed | null | undefined) =>
  !!b && a.title === b.title && a.options.length === b.options.length && a.options.every((o, i) => o.label === b.options[i].label) && Math.abs(Date.parse(a.endsAt) - Date.parse(b.endsAt)) < 6000;

/** A live update doesn't know who voted: your own vote stays with the same poll. */
export const keepVote = <P extends Timed & { voted: number | null }>(next: P | null, prev: P | null | undefined): P | null =>
  next && next.voted === null && prev && prev.voted !== null && samePoll(next, prev) ? { ...next, voted: prev.voted } : next;
export const keepBet = <P extends { id: string; bet: unknown }>(next: P, prev: P | null | undefined): P =>
  !next.bet && prev?.bet && prev.id === next.id ? { ...next, bet: prev.bet } : next;

export type Problem = "title" | "titleLong" | "few" | "many" | "same" | "optionShort" | "optionLong";
export function problemOf(a: Ask, kind: AskKind): Problem | null {
  const l = LIMITS[kind];
  if (length(a.title) < l.title[0]) return "title";
  if (length(a.title) > l.title[1]) return "titleLong";
  if (a.options.length < l.options[0]) return "few";
  if (a.options.length > l.options[1]) return "many";
  if (new Set(a.options.map((o) => o.toLowerCase())).size < a.options.length) return "same";
  if (a.options.some((o) => length(o) < l.option[0])) return "optionShort";
  return a.options.some((o) => length(o) > l.option[1]) ? "optionLong" : null;
}

export type Said = { user: string; text: string; at: number };
/** Short answers several people wrote lately, most said first. Each person counts once, by their last one. */
export function chatAnswers(said: readonly Said[], since: number, max: number, people = 3): { text: string; n: number }[] {
  const last = new Map<string, string>();
  for (const s of said) {
    const text = s.text.trim().replace(/[.!?,]+$/, "").replace(/\s+/g, " ");
    if (s.at < since || length(text) < 2 || length(text) > 15 || text.split(" ").length > 3) continue;
    if (/^[!@/]|https?:|[,;|:/]/.test(text) || !/[\p{L}\p{N}]/u.test(text)) continue;
    last.set(s.user.toLowerCase(), text);
  }
  const counts = new Map<string, { text: string; n: number }>();
  for (const text of last.values()) {
    const c = counts.get(text.toLowerCase()) ?? { text, n: 0 };
    c.n++;
    counts.set(text.toLowerCase(), c);
  }
  return [...counts.values()].filter((c) => c.n >= people).sort((a, b) => b.n - a.n).slice(0, max);
}

/** Whole percent of each part; nothing counted yet is nothing for all. */
export const shares = (parts: readonly number[]) => {
  const all = parts.reduce((a, b) => a + b, 0);
  return parts.map((p) => (all ? Math.round((p / all) * 100) : 0));
};

/** The one clearly ahead, or none on a tie. */
export function leader(parts: readonly number[]): number {
  const top = Math.max(...parts);
  return top > 0 && parts.filter((p) => p === top).length === 1 ? parts.indexOf(top) : -1;
}
