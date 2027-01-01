/** The panels of streamer mode, side by side in columns. Every size is a share of 100. */
export const PANELS = ["chat", "control", "songs", "rewards", "links", "events", "video", "mod", "log", "people", "stats"] as const;
export type PanelId = (typeof PANELS)[number];
export type Side = "left" | "right" | "top" | "bottom";
export type Column = { w: number; panels: { id: PanelId; h: number }[] };
export type Deck = Column[];
export type Rect = { x: number; y: number; w: number; h: number };

const column = (w: number, ...panels: [PanelId, number][]): Column => ({ w, panels: panels.map(([id, h]) => ({ id, h })) });
export const PRESETS = {
  streamer: [column(26, ["control", 100]), column(46, ["chat", 100]), column(28, ["songs", 60], ["links", 40])],
  full: [column(25, ["control", 64], ["rewards", 36]), column(40, ["chat", 100]), column(35, ["video", 36], ["songs", 34], ["events", 30])],
  /** Moderators watch what they moderate: the stream is the largest thing on their desk. */
  moderator: [column(25, ["control", 100]), column(47, ["video", 56], ["log", 44]), column(28, ["chat", 100])],
  chat: [column(100, ["chat", 100])],
} satisfies Record<string, Deck>;

const share = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n > 0;

/** Stored layouts are data from outside: known panels, each once, and the chat always there. */
export function isDeck(v: unknown): v is Deck {
  if (!Array.isArray(v)) return false;
  const seen = new Set<unknown>();
  const ok = v.every((c) => c && share(c.w) && Array.isArray(c.panels) && c.panels.length > 0 && c.panels.every((p: Column["panels"][number]) => {
    if (!p || !share(p.h) || !PANELS.includes(p.id) || seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  }));
  return ok && seen.has("chat");
}

/** A layout someone saved under a name of their own. */
export type SavedDeck = { name: string; deck: Deck };
export const DECK_NAME_MAX = 24;
export const DECKS_MAX = 12;
export const isSavedDecks = (v: unknown): v is SavedDeck[] =>
  Array.isArray(v) && v.length <= DECKS_MAX && v.every((s: SavedDeck) => s && typeof s.name === "string" && !!s.name && isDeck(s.deck)) && new Set(v.map((s: SavedDeck) => s.name)).size === v.length;

/** Saves the layout; a name already in use gets it instead of the old one. Null when the name is empty or the list is full. */
export function saveDeck(list: SavedDeck[], name: string, deck: Deck): SavedDeck[] | null {
  const clean = name.trim().replace(/\s+/g, " ").slice(0, DECK_NAME_MAX).trim();
  if (!clean) return null;
  if (list.some((s) => s.name === clean)) return list.map((s) => (s.name === clean ? { name: clean, deck } : s));
  return list.length < DECKS_MAX ? [...list, { name: clean, deck }] : null;
}

/** Same panels in the same places, within what the eye can tell. */
export const sameDeck = (a: Deck, b: Deck) => plan(a) === plan(b)
  && a.every((c, i) => Math.abs(c.w - b[i].w) < 0.5 && c.panels.every((p, k) => Math.abs(p.h - b[i].panels[k].h) < 0.5));

/** Drops empty columns and fills the space. */
function fill(deck: Deck): Deck {
  const columns = deck.filter((c) => c.panels.length);
  const wide = columns.reduce((n, c) => n + c.w, 0);
  return columns.map((c) => {
    const high = c.panels.reduce((n, p) => n + p.h, 0);
    return { w: (c.w / wide) * 100, panels: c.panels.map((p) => ({ id: p.id, h: (p.h / high) * 100 })) };
  });
}

const without = (deck: Deck, id: PanelId): Deck => deck.map((c) => ({ ...c, panels: c.panels.filter((p) => p.id !== id) }));
export const has = (deck: Deck, id: PanelId) => deck.some((c) => c.panels.some((p) => p.id === id));
export const remove = (deck: Deck, id: PanelId): Deck => id === "chat" ? deck : fill(without(deck, id));

/** Puts a panel next to another one, which gives up half its space; a whole column that only changes places keeps its width. */
export function place(deck: Deck, id: PanelId, target: PanelId, side: Side): Deck {
  if (id === target || !has(deck, target)) return deck;
  const after = side === "right" || side === "bottom" ? 1 : 0;
  const own = deck.find((c) => c.panels.length === 1 && c.panels[0].id === id)?.w;
  return fill(without(deck, id).flatMap((c) => {
    const at = c.panels.findIndex((p) => p.id === target);
    if (at < 0) return [c];
    if (side === "left" || side === "right") {
      const old = own ? c : { ...c, w: c.w / 2 };
      const fresh = column(own ?? c.w / 2, [id, 100]);
      return after ? [old, fresh] : [fresh, old];
    }
    const h = c.panels[at].h / 2;
    const panels = c.panels.map((p, i) => (i === at ? { ...p, h } : p));
    panels.splice(at + after, 0, { id, h });
    return [{ ...c, panels }];
  }));
}

export type Spot = { at: PanelId; side: Side };
const SIDES: readonly Side[] = ["left", "right", "top", "bottom"];
/** Another edge must be this much nearer before the landing place changes. */
const FIRM = 0.07;

/**
 * Where a panel held over the point (percent of the deck) would land. Judged by how the others
 * stand without it, which stays put, so what is shown meanwhile can never pull the answer about.
 */
export function spotAt(deck: Deck, id: PanelId, x: number, y: number, was: Spot | null): Spot | null {
  const [px, py] = [x, y].map((v) => Math.min(99.99, Math.max(0, v)));
  for (const [at, r] of rects(fill(without(deck, id))).panels) {
    if (px < r.x || px >= r.x + r.w || py < r.y || py >= r.y + r.h) continue;
    const across = (px - r.x) / r.w;
    const down = (py - r.y) / r.h;
    const far = [across, 1 - across, down, 1 - down];
    const best = far.indexOf(Math.min(...far));
    const old = was?.at === at ? SIDES.indexOf(was.side) : -1;
    return old >= 0 && far[old] - far[best] < FIRM ? was : { at, side: SIDES[best] };
  }
  return null;
}

const plan = (deck: Deck) => deck.map((c) => c.panels.map((p) => p.id).join("+")).join("|");
/** The deck with the panel put down there. Back where it came from, everything keeps its size. */
export function put(deck: Deck, id: PanelId, spot: Spot | null): Deck {
  if (!spot) return deck;
  const next = place(deck, id, spot.at, spot.side);
  return plan(next) === plan(deck) ? deck : next;
}

/** Joins the emptiest column beside the chat, or opens one to its left. */
export function add(deck: Deck, id: PanelId): Deck {
  if (has(deck, id)) return deck;
  const free = deck.filter((c) => !c.panels.some((p) => p.id === "chat")).sort((a, b) => a.panels.length - b.panels.length)[0];
  if (!free) return fill([column(40, [id, 100]), ...deck]);
  const h = 100 / free.panels.length;
  return fill(deck.map((c) => (c === free ? { ...c, panels: [...c.panels, { id, h }] } : c)));
}

/** One step in a direction, for the keyboard and the menu; null when there is nowhere to go. */
export function step(deck: Deck, id: PanelId, side: Side): Deck | null {
  const x = deck.findIndex((c) => c.panels.some((p) => p.id === id));
  if (x < 0) return null;
  const { panels } = deck[x];
  const y = panels.findIndex((p) => p.id === id);
  const forward = side === "right" || side === "bottom" ? 1 : -1;
  if (side === "top" || side === "bottom") {
    const other = panels[y + forward];
    if (!other) return null;
    const swapped = panels.slice();
    swapped[y + forward] = panels[y];
    swapped[y] = other;
    return deck.map((c, i) => (i === x ? { ...c, panels: swapped } : c));
  }
  const next = deck[x + forward];
  if (next) {
    // Alone in both columns, they trade places and keep their widths.
    if (panels.length === 1 && next.panels.length === 1) {
      return deck.map((c, i) => (i === x ? next : i === x + forward ? deck[x] : c));
    }
    return place(deck, id, next.panels[Math.min(y, next.panels.length - 1)].id, "bottom");
  }
  if (panels.length === 1) return null;
  const rest = without(deck, id).map((c, i) => (i === x ? { ...c, w: c.w / 2 } : c));
  rest.splice(forward > 0 ? x + 1 : x, 0, column(deck[x].w / 2, [id, 100]));
  return fill(rest);
}

/** Moves the edge after column `x`, or after panel `y` in it, by `by`; both neighbours keep at least `min`. */
export function resize(deck: Deck, x: number, y: number | null, by: number, min: number): Deck {
  const sizes = y === null ? deck.map((c) => c.w) : deck[x].panels.map((p) => p.h);
  const i = y ?? x;
  const both = sizes[i] + sizes[i + 1];
  const least = Math.min(min, both / 2);
  const first = Math.min(both - least, Math.max(least, sizes[i] + by));
  const size = (n: number, old: number) => (n === i ? first : n === i + 1 ? both - first : old);
  return y === null
    ? deck.map((c, n) => ({ ...c, w: size(n, c.w) }))
    : deck.map((c, n) => (n === x ? { ...c, panels: c.panels.map((p, k) => ({ ...p, h: size(k, p.h) })) } : c));
}

/** Both sides of an edge the same size. */
export const even = (deck: Deck, x: number, y: number | null): Deck => {
  const [a, b] = y === null ? [deck[x].w, deck[x + 1].w] : [deck[x].panels[y].h, deck[x].panels[y + 1].h];
  return resize(deck, x, y, (b - a) / 2, 0);
};

/** Where everything goes, in percent; panels keep one flat list, so moving one never restarts it. */
export function rects(deck: Deck) {
  const panels = new Map<PanelId, Rect>();
  const edges: { x: number; y: number | null; at: Rect }[] = [];
  let left = 0;
  deck.forEach((c, x) => {
    let top = 0;
    c.panels.forEach((p, y) => {
      panels.set(p.id, { x: left, y: top, w: c.w, h: p.h });
      top += p.h;
      if (y < c.panels.length - 1) edges.push({ x, y, at: { x: left, y: top, w: c.w, h: 0 } });
    });
    left += c.w;
    if (x < deck.length - 1) edges.push({ x, y: null, at: { x: left, y: 0, w: 0, h: 100 } });
  });
  return { panels, edges };
}
