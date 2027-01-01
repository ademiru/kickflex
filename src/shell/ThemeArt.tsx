import type { Theme } from "../state/themes";

/** The theme's own colours, as in tokens.css: frame, page, tiles, lines, words, what matters, and a landscape. */
type Paint = { frame: string; page: string; tile: string; rise: string; line: string; text: string; dim: string; accent: string; live: string; sky: string; sun: string; far: string; near: string };
const PAINT: Record<Theme, Paint> = {
  kick: { frame: "#15181c", page: "#101317", tile: "#1b1f24", rise: "#30353c", line: "#252a30", text: "#f8fafb", dim: "#59616c", accent: "#53fc18", live: "#ff4054", sky: "#23424a", sun: "#cfe8c0", far: "#1d5a4b", near: "#123a33" },
  glass: { frame: "rgb(24 26 32 / .62)", page: "rgb(10 11 14 / .3)", tile: "rgb(255 255 255 / .1)", rise: "rgb(255 255 255 / .2)", line: "rgb(255 255 255 / .16)", text: "#f6f7f9", dim: "rgb(255 255 255 / .42)", accent: "#53fc18", live: "#ff4054", sky: "#2d4a63", sun: "#ffe2b8", far: "#3c6f78", near: "#1d3d48" },
  oled: { frame: "#080809", page: "#000", tile: "#121214", rise: "#2b2b30", line: "#202023", text: "#f5f5f6", dim: "#55555c", accent: "#f5f5f6", live: "#ff4054", sky: "#26272d", sun: "#e9e9ee", far: "#3b3d46", near: "#17181c" },
  rust: { frame: "#18110e", page: "#1c1410", tile: "#291d17", rise: "#4b3224", line: "#38271e", text: "#fff3e7", dim: "#80604e", accent: "#f1a16d", live: "#f07647", sky: "#7b3f2a", sun: "#ffd3a1", far: "#a9593a", near: "#4c2719" },
  noel: { frame: "#0f1f19", page: "#0a1713", tile: "#162b23", rise: "#2f5143", line: "#1d352b", text: "#fcf7ea", dim: "#587364", accent: "#ffce6b", live: "#e5404a", sky: "#1b3350", sun: "#fff1cf", far: "#dfe9ec", near: "#b9cdd4" },
};

const SNOW = [[60, 24], [92, 31], [118, 20], [139, 34], [76, 42], [106, 50], [151, 22], [54, 70], [86, 88], [128, 92], [19, 98], [187, 40], [174, 92]];

/** The whole app, drawn small in one theme. */
export function ThemeArt({ theme }: { theme: Theme }) {
  const c = PAINT[theme];
  const noel = theme === "noel";
  return (
    <svg className="theme-art" viewBox="0 0 208 124" aria-hidden="true">
      {theme === "glass" && <>
        {/* What lies behind the window, out of focus. */}
        <filter id="ta-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="11" /></filter>
        <rect width="208" height="124" fill="#27405e" />
        <g filter="url(#ta-blur)"><circle cx="30" cy="26" r="38" fill="#8a5a86" /><circle cx="186" cy="20" r="42" fill="#3f88a0" /><circle cx="150" cy="116" r="46" fill="#c07c56" /><circle cx="42" cy="118" r="34" fill="#2f5f8c" /></g>
      </>}
      <rect width="208" height="124" fill={c.frame} />
      {/* The bar: the name, the search, the account. */}
      <path fill={c.text} d="M8 5h2v6H8zM11 5h2v6h-2zM14 5h2v6h-2zM17 5h2v6h-2z" />
      <path fill={noel ? "#e0313c" : theme === "kick" ? c.accent : c.dim} d="M21 5h2v6h-2zM24 5h2v6h-2zM27 5h2v6h-2zM30 5h2v6h-2z" />
      <rect x="74" y="4" width="62" height="8" rx="4" fill={c.tile} />
      <circle cx="197" cy="8" r="4" fill={c.accent} />
      {/* The sidebar. */}
      <rect x="6" y="19" width="16" height="9" rx="2.5" fill={c.rise} /><rect x="24" y="19" width="16" height="9" rx="2.5" fill={c.tile} />
      {[36, 48, 60, 72, 84].map((y, i) => (
        <g key={y}>
          <circle cx="11" cy={y + 3} r="3.600" fill={i ? c.rise : c.accent} />
          <rect x="18" y={y} width={[19, 15, 20, 13, 17][i]} height="2.400" rx="1.200" fill={c.dim} />
          <rect x="18" y={y + 4} width={[12, 10, 14, 9, 11][i]} height="2" rx="1" fill={c.rise} />
        </g>
      ))}
      {/* The page, with a stream and three more. */}
      <rect x="46.500" y="16.500" width="112" height="103" rx="5" fill={c.page} stroke={c.line} />
      <svg x="51" y="21" width="103" height="58" viewBox="0 0 103 58">
        <clipPath id={`ta-${theme}`}><rect width="103" height="58" rx="4" /></clipPath>
        <g clipPath={`url(#ta-${theme})`}>
          <rect width="103" height="58" fill={c.sky} />
          <circle cx="76" cy="17" r="7" fill={c.sun} />
          <path d="M0 42 22 23l14 12 17-19 24 24 10-8 16 13v13H0z" fill={c.far} />
          <path d="M0 47c18-8 34-4 50 0s34 4 53-3v14H0z" fill={c.near} />
        </g>
        <rect x="5" y="5" width="13" height="5.500" rx="1.500" fill={c.live} />
        <rect x="5" y="47" width="22" height="6.500" rx="3.200" fill={c.accent} />
      </svg>
      {[51, 86.5, 122].map((x, i) => (
        <g key={x}>
          <rect x={x} y="84" width="32" height="19" rx="3" fill={c.rise} />
          <rect x={x} y="106.500" width={[26, 21, 28][i]} height="2.600" rx="1.300" fill={c.text} />
          <rect x={x} y="111.500" width={[16, 19, 14][i]} height="2.200" rx="1.100" fill={c.dim} />
        </g>
      ))}
      {/* Chat. */}
      <rect x="162.500" y="16.500" width="41" height="103" rx="5" fill={c.frame} stroke={c.line} />
      {[24, 33, 42, 51, 60, 69, 78, 87].map((y, i) => (
        <g key={y}>
          <rect x="167" y={y} width={[9, 7, 11, 8, 10, 7, 9, 8][i]} height="2.600" rx="1.300" fill={[c.accent, c.live, c.dim][i % 3]} />
          <rect x={[178, 176, 180, 177, 179, 176, 178, 177][i]} y={y} width={[18, 14, 11, 20, 13, 21, 10, 17][i]} height="2.600" rx="1.300" fill={c.rise} />
        </g>
      ))}
      <rect x="167" y="105" width="32" height="10" rx="3" fill={c.tile} /><rect x="191" y="107.500" width="5" height="5" rx="1.500" fill={c.accent} />
      {noel && (
        <>
          <path d="m27 92 6 8h-3l5 7h-3.500l5.500 8H17l5.500-8H19l5-7h-3z" fill="#2f7a52" />
          <path d="M25.500 115h3v4h-3z" fill="#7a4a33" /><circle cx="27" cy="92" r="1.700" fill={c.accent} />
          <circle cx="24.500" cy="104" r="1.200" fill={c.live} /><circle cx="29.500" cy="109" r="1.200" fill={c.accent} /><circle cx="23" cy="112" r="1.200" fill={c.text} />
          <g fill="#fff" opacity="0.85">{SNOW.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="0.900" />)}</g>
        </>
      )}
    </svg>
  );
}
