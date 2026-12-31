/* The cloth of a Santa hat as a short chain: its foot sits on the head, the rest bends, falls and swings. */

export type Point = { x: number; y: number };
type Link = Point & { px: number; py: number };

/** Middle of the hat from the head to the pompom, in the avatar's own 58 px square. */
const REST: readonly Point[] = [
  { x: 21.5, y: 1 }, { x: 23.5, y: -7 }, { x: 28.5, y: -14 }, { x: 36.5, y: -18 }, { x: 45.5, y: -18 }, { x: 54, y: -14 }, { x: 61, y: -7 },
];
/** How firmly each piece keeps its shape: felt near the head, loose at the tip. */
const FIRM = [1, 0.5, 0.22, 0.07, 0.028, 0.014, 0.009];
const LENGTH = REST.map((p, i) => (i ? Math.hypot(p.x - REST[i - 1].x, p.y - REST[i - 1].y) : 0));
const TURN = REST.map((_, i) => {
  const angle = (n: number) => (n ? Math.atan2(REST[n].y - REST[n - 1].y, REST[n].x - REST[n - 1].x) : -Math.PI / 2);
  return i ? angle(i) - angle(i - 1) : 0;
});
const STEP = 1 / 120;
const FALL = 620 * STEP * STEP;
const KEEP = 0.984;
const HEAD = { x: 29, y: 29, r: 33 };
export const POMPOM = 5.6;

export class Hat {
  readonly links: Link[] = REST.map((p) => ({ ...p, px: p.x, py: p.y }));
  private spare = 0;

  constructor() {
    // It is met hanging, not falling into place.
    for (let i = 0; i < 600; i++) this.step();
  }

  /** `seconds` since the last call. True while it is still moving. */
  run(seconds: number): boolean {
    this.spare = Math.min(this.spare + seconds, 0.05);
    for (; this.spare >= STEP; this.spare -= STEP) this.step();
    return this.links.some((l) => Math.hypot(l.x - l.px, l.y - l.py) > 0.004);
  }

  /** A pointer passing at `at`, having come `dx`, `dy` since last time: brushes the cloth along. */
  brush(at: Point, dx: number, dy: number) {
    let touched = false;
    for (let i = 2; i < this.links.length; i++) {
      const l = this.links[i];
      const near = 1 - Math.hypot(l.x - at.x, l.y - at.y) / 26;
      if (near <= 0) continue;
      touched = true;
      const share = near * 0.16 * (i / this.links.length);
      const limit = (v: number) => Math.max(-2.2, Math.min(2.2, v * share));
      l.px -= limit(dx);
      l.py -= limit(dy);
    }
    return touched;
  }

  private step() {
    const { links } = this;
    for (let i = 1; i < links.length; i++) {
      const l = links[i];
      const vx = (l.x - l.px) * KEEP;
      const vy = (l.y - l.py) * KEEP;
      l.px = l.x;
      l.py = l.y;
      l.x += vx;
      l.y += vy + FALL;
    }
    for (let i = 1; i < links.length; i++) {
      const l = links[i];
      const from = links[i - 1];
      const before = i > 1 ? Math.atan2(from.y - links[i - 2].y, from.x - links[i - 2].x) : -Math.PI / 2;
      const angle = before + TURN[i];
      l.x += (from.x + Math.cos(angle) * LENGTH[i] - l.x) * FIRM[i];
      l.y += (from.y + Math.sin(angle) * LENGTH[i] - l.y) * FIRM[i];
      // Cloth does not stretch, and it lies on the head rather than going through it.
      const long = Math.hypot(l.x - from.x, l.y - from.y) || 1;
      l.x = from.x + ((l.x - from.x) / long) * LENGTH[i];
      l.y = from.y + ((l.y - from.y) / long) * LENGTH[i];
      const room = HEAD.r + (i === links.length - 1 ? POMPOM - 2 : 0);
      const deep = Math.hypot(l.x - HEAD.x, l.y - HEAD.y);
      if (i > 2 && deep < room) {
        l.x = HEAD.x + ((l.x - HEAD.x) / deep) * room;
        l.y = HEAD.y + ((l.y - HEAD.y) / deep) * room;
      }
    }
  }
}
