import { useEffect, useLayoutEffect, useRef } from "react";
import { Hat, POMPOM, type Point } from "../lib/hat";

/* Drawn in the avatar's own 58 px square; the brim follows the circle it sits on. */

const HALF = [21.5, 19.4, 16.6, 12.4, 8, 5, 3];
const f = (n: number) => n.toFixed(2);

/** A smooth line through the points. */
function curve(points: readonly Point[], first = "M") {
  let d = `${first}${f(points[0].x)} ${f(points[0].y)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, e] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    d += `C${f(b.x + (c.x - a.x) / 6)} ${f(b.y + (c.y - a.y) / 6)} ${f(c.x - (e.x - b.x) / 6)} ${f(c.y - (e.y - b.y) / 6)} ${f(c.x)} ${f(c.y)}`;
  }
  return d;
}

/** The cloth's line at `side` of its half width, -1 being the left edge. */
function along(links: readonly Point[], side: number, from = 0, to = links.length - 1) {
  const out: Point[] = [];
  for (let i = from; i <= to; i++) {
    const a = links[Math.max(0, i - 1)];
    const b = links[Math.min(links.length - 1, i + 1)];
    const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // The foot spreads along the head, not across the first bend.
    const [nx, ny] = i ? [-(b.y - a.y) / long, (b.x - a.x) / long] : [0.97, -0.24];
    out.push({ x: links[i].x + nx * HALF[i] * side, y: links[i].y + ny * HALF[i] * side + (i ? 0 : Math.abs(side) ** 2 * 9) });
  }
  return out;
}

const shapes = (links: readonly Point[]) => ({
  cloth: `${curve(along(links, -1))}${curve([...along(links, 1)].reverse(), "L")}Z`,
  shade: `${curve(along(links, 0.3))}${curve([...along(links, 1)].reverse(), "L")}Z`,
  light: curve(along(links, -0.62, 0, 5)),
  fold1: curve(along(links, 0.12, 1, 5)),
  fold2: curve(along(links, -0.3, 2, 4)),
  fold3: curve(along(links, 0.55, 0, 3)),
});

/** Tufts of fur: the same every time, uneven like the real thing. */
const uneven = (i: number) => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
const onHead = (deg: number, r: number): Point => ({ x: 29 + Math.cos((deg * Math.PI) / 180) * r, y: 29 + Math.sin((deg * Math.PI) / 180) * r });
const FROM = -152;
const TO = -57;
const arc = (r: number, a = FROM, b = TO) => {
  const [p, q] = [onHead(a, r), onHead(b, r)];
  return `M${f(p.x)} ${f(p.y)}A${r} ${r} 0 0 1 ${f(q.x)} ${f(q.y)}`;
};
const tufts = (row: number, count: number, r: number, size: number) => Array.from({ length: count }, (_, i) => {
  const p = onHead(FROM + ((TO - FROM) * (i + (row % 2) / 2)) / (count - 1), r + uneven(i + row * 31) * 1.2 - 0.6);
  return <circle key={i} cx={f(p.x)} cy={f(p.y)} r={f(size * (0.82 + uneven(i * 3 + row) * 0.36))} />;
});
const hairs = (count: number) => Array.from({ length: count }, (_, i) => {
  const at = FROM + 3 + ((TO - FROM - 6) * i) / (count - 1);
  const r = 26 + uneven(i + 5) * 6.5;
  const p = onHead(at, r);
  const q = onHead(at + 2.5 + uneven(i + 9) * 3, r + 1.8 * (uneven(i + 2) - 0.35));
  return `M${f(p.x)} ${f(p.y)}L${f(q.x)} ${f(q.y)}`;
}).join("");
const BALL = Array.from({ length: 13 }, (_, i) => {
  const a = (i / 13) * Math.PI * 2;
  return <circle key={i} cx={f(Math.cos(a) * (POMPOM - 1.7))} cy={f(Math.sin(a) * (POMPOM - 1.7))} r={f(1.7 + uneven(i + 60) * 0.6)} />;
});
const FUZZ = Array.from({ length: 16 }, (_, i) => {
  const a = uneven(i + 71) * Math.PI * 2;
  const r = 0.8 + uneven(i + 83) * (POMPOM - 2.2);
  return `M${f(Math.cos(a) * r)} ${f(Math.sin(a) * r)}l${f(Math.cos(a + 0.6) * 1.5)} ${f(Math.sin(a + 0.6) * 1.5)}`;
}).join("");
const LEAF = "M0 0C1.2-1 1.7-2.4 3-2.2 3.6-3.4 4.8-3.2 5.6-2.5 6.7-3 7.7-2 9.4-.4 7.7.9 6.8 1.9 5.7 1.5 4.8 2.4 3.7 2.4 3.1 1.4 1.8 1.7 1.2.9 0 0Z";

/** On the channel's picture. The pointer brushes it; at rest it costs nothing. */
export function SantaHat() {
  const svg = useRef<SVGSVGElement>(null);
  const hat = useRef<Hat>(null);
  hat.current ??= new Hat();

  const draw = () => {
    const el = svg.current;
    if (!el) return;
    const { links } = hat.current!;
    for (const [name, d] of Object.entries(shapes(links))) el.querySelectorAll(`[data-d="${name}"]`).forEach((p) => p.setAttribute("d", d));
    const end = links[links.length - 1];
    const before = links[links.length - 2];
    const turn = (Math.atan2(end.y - before.y, end.x - before.x) * 180) / Math.PI;
    el.querySelector("[data-ball]")!.setAttribute("transform", `translate(${f(end.x)} ${f(end.y)}) rotate(${f(turn)})`);
  };
  useLayoutEffect(draw, []);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let last = 0;
    let from: Point | null = null;
    const tick = (now: number) => {
      const moving = hat.current!.run(last ? (now - last) / 1000 : 1 / 60);
      last = now;
      draw();
      frame = moving ? requestAnimationFrame(tick) : 0;
      if (!moving) last = 0;
    };
    const move = (e: PointerEvent) => {
      const box = svg.current!.getBoundingClientRect();
      const scale = 58 / (box.width || 58);
      const at = { x: (e.clientX - box.left) * scale, y: (e.clientY - box.top) * scale };
      const near = at.x > -30 && at.x < 95 && at.y > -60 && at.y < 60;
      if (near && from && hat.current!.brush(at, at.x - from.x, at.y - from.y) && !frame) frame = requestAnimationFrame(tick);
      from = near ? at : null;
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
    };
  }, []);

  return (
    <svg ref={svg} className="ny-hat" viewBox="0 0 58 58" aria-hidden="true">
      <defs>
        <linearGradient id="hat-red" x1="0" y1="0" x2="1" y2="0.35"><stop stopColor="#ef4a50" /><stop offset="0.42" stopColor="#cf2530" /><stop offset="1" stopColor="#9c1420" /></linearGradient>
        <linearGradient id="hat-dark" x1="0" y1="0" x2="1" y2="0.6"><stop stopColor="#7c0c18" stopOpacity="0" /><stop offset="1" stopColor="#5e0711" stopOpacity="0.75" /></linearGradient>
        <radialGradient id="hat-ball" cx="0.36" cy="0.3" r="0.8"><stop stopColor="#fff" /><stop offset="0.6" stopColor="#eef2f6" /><stop offset="1" stopColor="#b9c6d3" /></radialGradient>
        <linearGradient id="hat-fur" x1="0.2" y1="0" x2="0.5" y2="1"><stop stopColor="#fff" /><stop offset="0.6" stopColor="#edf1f5" /><stop offset="1" stopColor="#c0ccd8" /></linearGradient>
        <clipPath id="hat-cloth"><path data-d="cloth" /></clipPath>
        <clipPath id="hat-head"><circle cx="29" cy="29" r="29" /></clipPath>
      </defs>
      {/* What it throws on the picture below. */}
      <path d={arc(23.2)} clipPath="url(#hat-head)" fill="none" stroke="#000" strokeOpacity="0.34" strokeWidth="6" strokeLinecap="round" />
      <path data-d="cloth" fill="url(#hat-red)" />
      <g clipPath="url(#hat-cloth)" fill="none" strokeLinecap="round">
        <path data-d="shade" fill="url(#hat-dark)" />
        <path data-d="light" stroke="#ff8f8a" strokeOpacity="0.5" strokeWidth="2.6" />
        <path data-d="fold1" stroke="#6d0914" strokeOpacity="0.5" strokeWidth="1.3" />
        <path data-d="fold2" stroke="#86101c" strokeOpacity="0.55" strokeWidth="0.9" />
        <path data-d="fold3" stroke="#560610" strokeOpacity="0.45" strokeWidth="1.6" />
        <path d={arc(34)} stroke="#4d050e" strokeOpacity="0.5" strokeWidth="3.5" />
      </g>
      <g data-ball="">
        <g fill="#c3cfdb" transform="translate(.4 .5)">{BALL}</g>
        <g fill="url(#hat-ball)">{BALL}<circle r={POMPOM - 0.9} /></g>
        <path d={FUZZ} stroke="#a9b7c5" strokeOpacity="0.7" strokeWidth="0.5" strokeLinecap="round" />
      </g>
      <g>
        <g fill="#a9b8c7">{tufts(0, 17, 25.6, 2.5)}</g>
        <path d={arc(29)} fill="none" stroke="#e9eef3" strokeWidth="7" strokeLinecap="round" />
        <g fill="url(#hat-fur)">{tufts(1, 16, 26.7, 2.5)}{tufts(2, 17, 31.4, 2.4)}{tufts(3, 14, 29.2, 2.7)}</g>
        <path d={hairs(46)} fill="none" stroke="#9fb0c0" strokeOpacity="0.62" strokeWidth="0.5" strokeLinecap="round" />
      </g>
      {/* A sprig of holly on the brim. */}
      <g transform="translate(11.6 6.4) rotate(-34)" stroke="#0f3d22" strokeWidth="0.35">
        <path d={LEAF} fill="#2f8a4a" transform="rotate(-158) scale(.86)" /><path d={LEAF} fill="#23713b" transform="rotate(-28) scale(.86)" />
        <g fill="#d92632" stroke="#7c0c18"><circle cx="-1" cy="-.3" r="1.7" /><circle cx="1.7" cy=".2" r="1.6" /><circle cx=".2" cy="1.8" r="1.6" /></g>
        <g fill="#fff" fillOpacity="0.8" stroke="none"><circle cx="-1.5" cy="-.9" r=".45" /><circle cx="1.2" cy="-.4" r=".4" /></g>
      </g>
    </svg>
  );
}
