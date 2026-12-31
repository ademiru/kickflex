import { useRef } from "react";
import { useLights } from "./lights";

/* The view behind the New Year wish: a painted night, with quiet sky where the words go. */

/** The same numbers every time, so the forest never moves. */
function dice(seed: number) {
  let n = seed;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

/** A fir of drooping tiers, standing on (x, y). */
function fir(x: number, y: number, h: number, wide = 0.22) {
  const side: [dx: number, y: number][] = [];
  for (let i = 1; i <= 5; i++) {
    const out = h * wide * (0.28 + i * 0.144);
    const at = y - h * (1 - i * 0.19);
    side.push([out, at]);
    if (i < 5) side.push([out * 0.52, at - h * 0.035]);
  }
  const point = ([dx, at]: [number, number], sign: number) => `${(x + dx * sign).toFixed(1)} ${at.toFixed(1)}`;
  return `M${x} ${(y - h).toFixed(1)}L${side.map((p) => point(p, -1)).join("L")}Q${x} ${(y - h * 0.01).toFixed(1)} ${side.reverse().map((p) => point(p, 1)).join("L")}Z`;
}

function forest(seed: number, from: number, to: number, step: number, tall: number, ground: (x: number) => number) {
  const roll = dice(seed);
  let d = "";
  for (let x = from; x < to; x += step * (0.6 + roll() * 0.8)) d += fir(Math.round(x), ground(x) + 4, tall * (0.6 + roll() * 0.55));
  return d;
}

const roll = dice(41);
const STARS = Array.from({ length: 70 }, () => ({ x: roll() * 860, y: roll() ** 1.4 * 200, r: 0.4 + roll() ** 3 * 1.1, o: 0.3 + roll() * 0.6 }));
const FAR = forest(7, -10, 870, 15, 44, (x) => 262 - Math.sin(x / 130) * 7);
const LEFT = forest(19, -20, 215, 25, 98, (x) => 296 + x * 0.05);
const RIGHT = forest(23, 742, 890, 26, 108, () => 300);

const LIGHTS = [
  [663, 226, 0], [655, 238, 1], [669, 240, 2], [648, 252, 2], [661, 254, 0], [676, 253, 1], [642, 267, 1], [655, 269, 2], [670, 268, 0], [683, 267, 2],
] as const;
const COLORS = ["#ffd98a", "#ff8f7d", "#bfe3ff"];

export function WinterNight() {
  const el = useRef<SVGSVGElement>(null);
  useLights(el);
  return (
    <svg ref={el} className="wn" viewBox="0 0 860 340" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="wn-sky" x2="0" y2="1"><stop stopColor="#0b1430" /><stop offset="0.5" stopColor="#25345f" /><stop offset="0.78" stopColor="#6d6a94" /><stop offset="1" stopColor="#d3a0a0" /></linearGradient>
        <radialGradient id="wn-halo"><stop stopColor="#f3ecdc" stopOpacity="0.34" /><stop offset="1" stopColor="#f3ecdc" stopOpacity="0" /></radialGradient>
        <linearGradient id="wn-m1" x2="0" y2="1"><stop stopColor="#5a628f" /><stop offset="1" stopColor="#a08cab" /></linearGradient>
        <linearGradient id="wn-m2" x2="0" y2="1"><stop stopColor="#3f4b78" /><stop offset="1" stopColor="#77759c" /></linearGradient>
        <linearGradient id="wn-snow" x2="0" y2="1"><stop stopColor="#dfe5f4" /><stop offset="1" stopColor="#8f9cc4" /></linearGradient>
        <linearGradient id="wn-near" x2="0" y2="1"><stop stopColor="#f2f4fb" /><stop offset="1" stopColor="#a9b5d6" /></linearGradient>
        <radialGradient id="wn-warm"><stop stopColor="#ffc774" stopOpacity="0.75" /><stop offset="1" stopColor="#ffc774" stopOpacity="0" /></radialGradient>
        <linearGradient id="wn-tree" x2="1"><stop stopColor="#2f6a55" /><stop offset="1" stopColor="#173f3a" /></linearGradient>
      </defs>
      <rect width="860" height="340" fill="url(#wn-sky)" />
      {STARS.map((s, i) => <circle key={i} className={i % 6 ? undefined : `ny-blink-${(i % 3) + 1}`} cx={s.x} cy={s.y} r={s.r} fill="#fff" opacity={s.o} />)}
      <circle cx="120" cy="72" r="92" fill="url(#wn-halo)" />
      <circle cx="120" cy="72" r="25" fill="#f5eedd" />
      <g fill="#ddd2bd" opacity="0.6"><circle cx="112" cy="65" r="5" /><circle cx="128" cy="78" r="6.5" /><circle cx="126" cy="60" r="2.6" /><circle cx="111" cy="83" r="3" /></g>

      <path fill="url(#wn-m1)" d="M0 224 58 190 96 206 170 150 214 184 262 164 330 216 402 182 452 204 524 158 580 196 634 172 712 214 770 176 860 218V300H0Z" />
      <path fill="#e9e4ef" opacity="0.55" d="M170 150 214 184 196 180 184 190 172 172 156 184 144 180ZM524 158 580 196 556 190 542 198 528 178 508 190 494 184ZM262 164 294 189 276 186 262 180 246 184 240 173ZM770 176 806 194 788 194 774 190 756 198 744 196Z" />
      <path fill="url(#wn-m2)" d="M0 250 84 216 150 242 236 206 318 246 420 222 506 250 596 214 690 248 776 222 860 246V310H0Z" />
      <path fill="#4c5782" d={FAR} />
      <path fill="url(#wn-snow)" d="M0 268C120 244 236 252 372 268S640 250 860 262V340H0Z" />
      <path fill="#24325a" d={LEFT} /><path fill="#24325a" d={RIGHT} />

      {/* The cabin, its light on the snow, and the smoke of a fire inside. */}
      <ellipse cx="566" cy="292" rx="112" ry="26" fill="url(#wn-warm)" />
      {[0, 1, 2].map((i) => <circle key={i} className="wn-smoke" style={{ animationDelay: `${i * -2.4}s` }} cx="599" cy="205" r="5" fill="#cfd0e2" />)}
      <path fill="#4a3040" d="M590 210h17v32h-17z" /><path fill="#f4f6fc" d="M587 206q11.500-6 23 0v6h-23z" />
      <path fill="#5b3a3f" d="M516 246h102v44H516z" /><path fill="#6d474a" d="M516 246h102v7H516zM516 262h102v2H516zM516 276h102v2H516z" />
      <path fill="#3e2935" d="M502 250 567 208 632 250 626 254 567 217 508 254Z" />
      <path fill="#f4f6fc" d="M498 249C520 238 545 214 562 204Q567 201 572 204C589 214 614 238 636 249Q637 254 630 253C607 243 585 225 567 215 549 225 527 243 504 253Q497 254 498 249Z" />
      <path fill="#5b3a3f" d="M522 248 567 218 612 248Z" /><circle cx="567" cy="236" r="6" fill="#ffd68a" />
      <g fill="#ffd68a"><rect x="525" y="258" width="22" height="19" rx="2" /><rect x="587" y="258" width="22" height="19" rx="2" /></g>
      <path stroke="#5b3a3f" strokeWidth="2" d="M536 258v19M525 267.500h22M598 258v19M587 267.500h22" />
      <path fill="#8d2f39" d="M557 290v-26q0-10 10-10t10 10v26z" /><circle cx="567" cy="267" r="5" fill="none" stroke="#4f8a62" strokeWidth="2.600" /><circle cx="573" cy="277" r="1.200" fill="#ffd68a" />
      <path fill="#f4f6fc" d="M523 279q13-4 26 0v3h-26zM585 279q13-4 26 0v3h-26z" />

      {/* The tree, taller than the door. */}
      <ellipse cx="663" cy="291" rx="46" ry="11" fill="url(#wn-warm)" opacity="0.7" />
      <path fill="#4a3040" d="M659 280h8v12h-8z" /><path fill="url(#wn-tree)" d={fir(663, 288, 86, 0.36)} />
      <path fill="#f4f6fc" opacity="0.8" d="M663 204Q658 217 653 221 659 220 661 217 665 222 672 221 666 215 663 204Z" />
      {LIGHTS.map(([x, y, c], i) => <circle key={i} className={`ny-blink-${(i % 3) + 1}`} cx={x} cy={y} r="2" fill={COLORS[c]} />)}
      <circle cx="663" cy="204" r="13" fill="url(#wn-warm)" /><path fill="#ffe2a0" d="m663 196 2.300 5.200 5.700.6-4.300 3.800 1.200 5.600-4.900-2.900-4.900 2.900 1.200-5.600-4.300-3.800 5.700-.6z" />

      <path fill="url(#wn-near)" d="M0 304C130 278 270 288 420 300S700 282 860 296V340H0Z" />
      <path fill="#ffdca0" opacity="0.5" d="M558 291h18l14 16q4 14-22 33h-46q34-20 34-32z" />
      <g fill="#7f8db8" opacity="0.5"><ellipse cx="470" cy="318" rx="3.200" ry="1.500" /><ellipse cx="484" cy="314" rx="3" ry="1.400" /><ellipse cx="496" cy="316" rx="2.800" ry="1.300" /><ellipse cx="509" cy="311" rx="2.600" ry="1.200" /><ellipse cx="520" cy="312" rx="2.400" ry="1.100" /></g>
    </svg>
  );
}
