import { useRef, type ReactNode } from "react";
import { useLights } from "./lights";

/* Pixel pictures in the wordmark's own language: whole blocks, light from the left. */

type Block = [x: number, y: number, w: number, h: number, color: string, blink?: 1 | 2 | 3];
const draw = (blocks: readonly Block[]): ReactNode => blocks.map(([x, y, w, h, color, blink], i) =>
  <rect key={i} x={x} y={y} width={w} height={h} fill={color} className={blink ? `ny-blink-${blink}` : undefined} />);

const SNOW = "#e9f1f6";
const SHADE = "#b7c9d8";
const RED = "#d8484f";
const GOLD = "#ffcf6b";
const BLUE = "#7db4e6";

function fir(cx: number, top: number, tiers: [y: number, rows: number, from: number, to: number][], [light, mid, dark]: string[], snow: string): Block[] {
  return tiers.flatMap(([y, rows, from, to]) => Array.from({ length: rows }, (_, i): Block[] => {
    const half = Math.round(from + ((to - from) * i) / (rows - 1));
    const at = top + y + i;
    const edge = Math.max(1, Math.round(half * 0.55));
    const row: Block[] = [
      [cx - half, at, edge, 1, light],
      [cx - half + edge, at, half * 2 + 1 - edge * 2, 1, mid],
      [cx + half + 1 - edge, at, edge, 1, dark],
    ];
    // Snow rests on the ends of each branch.
    if (i === rows - 1) row.push([cx - half, at, 3, 1, snow], [cx + half - 1, at, 2, 1, SHADE], [cx - Math.round(half / 3), at, 3, 1, snow]);
    if (i === rows - 2) row.push([cx - half, at, 1, 1, snow]);
    return row;
  }).flat());
}

const GREEN = ["#3f9e58", "#267a41", "#175a30"];
const TREE: Block[] = [
  [13, 31, 5, 4, "#6d4630"], [16, 31, 2, 4, "#4e3021"],
  ...fir(15, 0, [[4, 8, 1, 6], [10, 9, 3, 9], [17, 11, 5, 13], [25, 6, 8, 14]], GREEN, SNOW),
  [15, 0, 1, 5, GOLD], [13, 2, 5, 1, GOLD], [14, 1, 3, 3, GOLD], [15, 2, 1, 1, "#fff6d8"],
  // A string of lights winding down.
  [13, 9, 1, 1, GOLD, 1], [17, 10, 1, 1, RED, 2], [11, 14, 2, 2, RED, 3], [15, 15, 1, 1, GOLD, 2], [19, 16, 2, 2, BLUE, 1],
  [9, 21, 1, 1, GOLD, 2], [13, 22, 2, 2, BLUE, 3], [18, 23, 1, 1, GOLD, 1], [22, 24, 2, 2, RED, 2],
  [5, 27, 2, 2, RED, 1], [10, 28, 1, 1, GOLD, 3], [15, 27, 2, 2, GOLD, 2], [20, 28, 1, 1, RED, 3], [24, 28, 1, 1, GOLD, 1],
];

const gift = (x: number, y: number, w: number, h: number, box: string, dark: string, ribbon: string): Block[] => [
  [x, y, w, h, box], [x + w - 2, y, 2, h, dark], [x + Math.floor(w / 2) - 1, y, 2, h, ribbon], [x - 1, y, w + 2, 2, box],
  [x + Math.floor(w / 2) - 1, y, 2, 2, ribbon], [x + Math.floor(w / 2) - 3, y - 2, 2, 2, ribbon], [x + Math.floor(w / 2) + 1, y - 2, 2, 2, ribbon],
];

/** The tree on its own patch of snow, with two presents. */
export function Tree({ width, className }: { width: number; className?: string }) {
  const el = useRef<SVGSVGElement>(null);
  useLights(el);
  return (
    <svg ref={el} className={className} width={width} height={width} viewBox="0 0 40 40" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="2" y="36" width="36" height="3" fill={SNOW} /><rect x="6" y="35" width="27" height="1" fill={SNOW} /><rect x="4" y="39" width="32" height="1" fill={SHADE} />
      <g transform="translate(4 1)">{draw(TREE)}</g>
      {draw([...gift(5, 31, 7, 5, RED, "#a5333b", SNOW), ...gift(27, 32, 6, 4, "#4d86b8", "#356491", GOLD)])}
    </svg>
  );
}

const far = ["#2b4254", "#25394a", "#1f3040"];
const CABIN: Block[] = [
  // Chimney, then a roof under thick snow, stepping down on both sides.
  [40, 2, 5, 9, "#6b4a3f"], [43, 2, 2, 9, "#523831"], [39, 1, 7, 2, SNOW],
  ...Array.from({ length: 12 }, (_, i): Block[] => [
    [27 - i * 2, 4 + i, 4 + i * 4, 1, i < 8 ? SNOW : "#4a3029"], [27 + i * 2, 4 + i, 4, 1, i < 8 ? SHADE : "#3a2520"],
  ]).flat(),
  [3, 15, 53, 2, SNOW], [4, 17, 51, 1, SHADE],
  [8, 18, 42, 18, "#7a5140"], [36, 18, 14, 18, "#65412f"],
  ...[21, 25, 29, 33].map((y): Block => [8, y, 42, 1, "#5b3a2c"]),
  // The door with a wreath, and two warm windows.
  [25, 22, 9, 14, "#4a2c22"], [26, 23, 7, 13, "#8d3b3b"], [31, 30, 1, 1, GOLD], [28, 25, 3, 3, "#2f8a4a"], [29, 26, 1, 1, "#8d3b3b"], [29, 28, 1, 1, RED],
  ...[12, 38].flatMap((x): Block[] => [
    [x - 1, 21, 10, 9, "#4a2c22"], [x, 22, 8, 7, "#ffd07a"], [x, 22, 8, 2, "#ffe3a6"], [x + 4, 22, 1, 7, "#4a2c22"], [x, 25, 8, 1, "#4a2c22"], [x - 1, 30, 10, 1, SNOW],
  ]),
];

const SNOWMAN: Block[] = [
  [3, 0, 6, 4, "#20262d"], [1, 4, 10, 1, "#20262d"], [3, 3, 6, 1, RED],
  [3, 5, 6, 5, SNOW], [8, 6, 1, 4, SHADE], [4, 6, 1, 1, "#20262d"], [7, 6, 1, 1, "#20262d"], [5, 7, 3, 1, "#ee8a3a"],
  [2, 10, 8, 2, RED], [8, 12, 2, 3, RED],
  [1, 11, 10, 8, SNOW], [2, 10, 8, 2, RED], [9, 12, 2, 7, SHADE], [8, 12, 2, 3, RED], [5, 13, 1, 1, "#20262d"], [5, 16, 1, 1, "#20262d"],
  [-2, 12, 3, 1, "#6d4630"], [-3, 11, 1, 1, "#6d4630"], [11, 12, 3, 1, "#6d4630"], [14, 11, 1, 1, "#6d4630"],
];

/** A picture written as rows of letters; runs of one letter become one block. */
const rows = (lines: readonly string[], colors: Record<string, string>, x = 0, y = 0): Block[] => lines.flatMap((line, i) =>
  [...line.matchAll(/([a-z])\1*/g)].map((m): Block => [x + m.index, y + i, m[0].length, 1, colors[m[1]]]));

const DEER = [
  "a..a...........", "a.aa..a........", ".aa.aa.........", "..bbb..........", ".blbbb.........", "nbebbb.........", ".lbbbb.........", "...sss.........", "...ssssbbbbbb..",
  "...bbsbbbbbbbbw", "...bbsbbbbbbbbw", "...lbbbbbbbbbd.", "....ll.lllbbbd.", "....bb.....bbd.", "....bb.....b.d.", "....b.d....b.d.", "....b.d....b.d.", "....h.h....h.h.",
];
const DEER_COLORS = { a: "#8a6a4c", b: "#a9714a", l: "#d2a27a", d: "#7d5136", e: "#1c1512", n: "#ff5a52", s: RED, w: SNOW, h: "#33241c" };
const MOON = [
  "....mmmmmm....", "..mmmmmmmmmm..", ".mmmmgmmmmmmm.", ".mmmgggmmmmmm.", "mmmmmgmmmmmmms", "mmmmmmmmmmmmms", "mmmmmmmmmggmms", "mmgmmmmmmggmss", "mmmmmmmmmmmmss",
  "mmmmmgmmmmmmss", ".mmmmmmmmmmss.", ".smmmmmmmmsss.", "..ssmmmmssss..", "....ssssss....",
];
const lantern = (x: number, blink: 1 | 2 | 3): Block[] => [
  [x - 7, 24, 19, 17, "#ffd07a14"], [x - 4, 26, 13, 12, "#ffd07a22", blink],
  [x + 2, 34, 1, 19, "#2a3138"], [x + 1, 51, 3, 3, "#2a3138"],
  [x, 27, 5, 1, "#2a3138"], [x + 1, 26, 3, 1, SNOW], [x, 28, 5, 6, "#2a3138"], [x + 1, 28, 3, 5, "#ffd98e"], [x + 2, 29, 1, 3, "#fff5d6"],
];
const FENCE: Block[] = [
  [0, 48, 44, 1, "#6d4a36"], [0, 51, 44, 1, "#5a3b2b"], [0, 47, 44, 1, SNOW],
  ...[0, 9, 18, 27, 36, 43].flatMap((x): Block[] => [[x, 46, 2, 8, "#7d5640"], [x + 1, 46, 1, 8, "#5a3b2b"], [x, 45, 2, 1, SNOW]]),
];
const STARS: Block[] = [
  [12, 8, 1, 1, "#dfeaf3", 1], [31, 20, 1, 1, "#9fb6c8"], [47, 5, 1, 1, "#9fb6c8"], [58, 14, 1, 1, "#dfeaf3", 2], [76, 7, 1, 1, "#9fb6c8"], [90, 17, 1, 1, "#dfeaf3"],
  [104, 4, 1, 1, "#dfeaf3", 3], [118, 12, 1, 1, "#9fb6c8"], [131, 22, 1, 1, "#9fb6c8"], [142, 6, 1, 1, "#dfeaf3"], [155, 15, 1, 1, "#dfeaf3", 1],
];
/** Rolling hills, in steps. */
const HILLS: Block[] = Array.from({ length: 80 }, (_, i) => {
  const top = Math.round(12 + Math.sin((i / 80) * Math.PI * 2) * 6 + Math.sin((i / 80) * Math.PI * 6 + 1) * 3);
  return [i * 2, top, 2, 34 - top, "#1b2c3b"] as Block;
});

/** The whole view: hills and firs run the full width, the cabin and the tree stand at the end. */
export function Scenery() {
  const el = useRef<HTMLDivElement>(null);
  useLights(el);
  return (
    <div ref={el} className="ny-view" aria-hidden="true">
      <svg className="ny-sky" width="100%" height="60" shapeRendering="crispEdges">
        <defs><pattern id="ny-sky" width="328" height="60" patternUnits="userSpaceOnUse"><g transform="scale(2)">{draw(STARS)}</g></pattern></defs>
        <rect width="100%" height="100%" fill="url(#ny-sky)" />
      </svg>
      <svg className="ny-moon" width="28" height="28" viewBox="0 0 14 14" shapeRendering="crispEdges">{draw(rows(MOON, { m: "#f6efd6", g: "#dcd2b2", s: "#c9bf9f" }))}</svg>
      <svg className="ny-hills" width="100%" height="68" shapeRendering="crispEdges">
        <defs><pattern id="ny-hills" width="320" height="68" patternUnits="userSpaceOnUse"><g transform="scale(2)">{draw(HILLS)}</g></pattern></defs>
        <rect width="100%" height="100%" fill="url(#ny-hills)" />
      </svg>
      <svg className="ny-far" width="100%" height="76" shapeRendering="crispEdges">
        <defs>
          <pattern id="ny-far" width="248" height="76" patternUnits="userSpaceOnUse">
            <g transform="scale(2)">
              {draw([
                ...fir(12, 6, [[0, 7, 0, 4], [6, 9, 2, 7], [14, 14, 4, 9]], far, "#6d8799"),
                ...fir(38, 13, [[0, 6, 0, 3], [5, 8, 2, 5], [12, 10, 3, 7]], far, "#6d8799"),
                ...fir(76, 3, [[0, 8, 0, 4], [7, 10, 2, 7], [16, 15, 4, 10]], far, "#6d8799"),
                ...fir(104, 11, [[0, 6, 0, 3], [5, 9, 2, 6], [13, 12, 3, 8]], far, "#6d8799"),
              ])}
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#ny-far)" />
      </svg>
      <svg className="ny-ground" width="100%" height="28" shapeRendering="crispEdges">
        <defs>
          <pattern id="ny-ground" width="320" height="28" patternUnits="userSpaceOnUse">
            <g transform="scale(2)">
              {draw([[0, 4, 160, 10, "#dfe9f0"], [8, 3, 46, 1, SNOW], [16, 2, 26, 1, SNOW], [84, 3, 58, 1, SNOW], [96, 2, 34, 1, SNOW], [106, 1, 12, 1, SNOW],
                [0, 9, 160, 5, "#c9d8e3"], [30, 8, 40, 1, "#c9d8e3"], [118, 8, 30, 1, "#c9d8e3"], [0, 12, 160, 2, SHADE]])}
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#ny-ground)" />
      </svg>
      <svg className="ny-front" width="560" height="116" viewBox="-108 0 280 58" shapeRendering="crispEdges">
        {[0, 1, 2].map((i) => <rect key={i} className="ny-smoke" x={109} y={8} width="4" height="3" fill="#8fa3b3" />)}
        <g transform="translate(-100 0)">{draw(FENCE)}</g>
        {draw([...lantern(-50, 1), ...rows(DEER, DEER_COLORS, -28, 35)])}
        <g transform="translate(68 14)">{draw(CABIN)}</g>
        {/* Lights along the eaves, and what the windows throw on the snow. */}
        {draw([RED, GOLD, BLUE, "#6fc487", GOLD, RED, BLUE, GOLD, "#6fc487", RED].map((color, i): Block => [73 + i * 5, 32 + (i % 2), 1, 2, color, ((i % 3) + 1) as 1 | 2 | 3]))}
        {draw([[79, 51, 10, 1, "#ffdc9a"], [78, 52, 12, 2, "#ffe2ac99"], [105, 51, 10, 1, "#ffdc9a"], [104, 52, 12, 2, "#ffe2ac99"], [94, 51, 8, 3, "#c4b3a6"]])}
        <g transform="translate(132 13)">{draw(TREE)}</g>
        <g transform="translate(46 31)">{draw(SNOWMAN)}</g>
        {draw([...gift(134, 42, 9, 7, RED, "#a5333b", SNOW), ...gift(153, 44, 8, 5, "#4d86b8", "#356491", GOLD), ...gift(146, 45, 6, 5, GOLD, "#d49c37", RED)])}
        {draw([[132, 49, 34, 1, SNOW], [44, 50, 16, 1, SNOW], [72, 50, 56, 1, SNOW]])}
      </svg>
    </div>
  );
}
