/** The order in `saved` with what `all` has gained since, and without what it lost. */
export function arranged<T extends string>(saved: readonly string[], all: readonly T[]): T[] {
  const known = [...new Set(saved)].filter((id): id is T => (all as readonly string[]).includes(id));
  return [...known, ...all.filter((id) => !known.includes(id))];
}

/** `next` is some of `all` in a new order; the ones left out keep the places they had. */
export function reordered<T>(all: readonly T[], next: readonly T[]): T[] {
  const rest = [...next];
  return all.map((id) => (next.includes(id) ? rest.shift()! : id));
}

export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export type Box = { x: number; y: number; w: number; h: number };

/** Which box holds the point; -1 between them. */
export function boxAt(boxes: readonly Box[], x: number, y: number): number {
  return boxes.findIndex((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
}
