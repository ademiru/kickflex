import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { useXpSession } from "../../state/xpSession";
import { Img } from "../../ui/common";
import "./levelGem.css";

/** Kick's own badge for every ten levels: its outline, its colour, its lower edge, and where its number stands. */
const TIERS: readonly (readonly [path: string, color: string, edge: string, middle: number])[] = [
  ["M20 3a17 17 0 1 0 0 34 17 17 0 0 0 0-34z", "#dcdee2", "#8f939b", 20],
  ["M8 3h24q5 0 5 5v24q0 5-5 5H8q-5 0-5-5V8q0-5 5-5z", "#ffee55", "#c9ad00", 20],
  ["M17 3.900q3-2 6 0C31 9.500 37 19 37 28q0 3-3 4.500-14 7-28 0Q3 31 3 28 3 19 9 9.500 12.500 6 17 3.900z", "#ff5cb6", "#c42a80", 22.500],
  ["M7 3h26q4 0 4 4v20q0 2.500-2 3.700L22 36.600q-2 1-4 0L5 30.700Q3 29.500 3 27V7q0-4 4-4z", "#17e9f7", "#0596a6", 18.500],
  ["M7 3h26q4 0 4 4v13a17 17 0 0 1-34 0V7q0-4 4-4z", "#2ef5b2", "#0d9a6b", 19],
  ["M18 3.300q2-1 4 0l13 7.200q2 1.100 2 3.500v12q0 2.400-2 3.500l-13 7.200q-2 1-4 0L5 29.500Q3 28.400 3 26V14q0-2.400 2-3.500z", "#8296ff", "#4055d6", 20],
  ["M9.500 3.200 20 7l10.500-3.800q3-.7 3.700 2.300L37 20l-2.800 14.500q-.7 3-3.700 2.300L20 33 9.500 36.800q-3 .7-3.700-2.300L3 20 5.800 5.500q.7-3 3.700-2.300z", "#b9f738", "#5f9a12", 20],
];
/** A stretch of water twice as long as one wave, so moving it by a wave starts it over unseen. */
const WAVE = "M-20 0q5-2.600 10 0t10 0 10 0 10 0 10 0 10 0 10 0 10 0V48H-20z";

/**
 * The level as a vessel in the shape and colour of Kick's badge: what it holds is the way to the next
 * level. It lies still until XP arrives or somebody points at it; then a drop falls in and the water moves.
 */
export function LevelGem({ level, share, badge, size }: { level: number; share: number | null; badge?: string | null; size: number }) {
  const id = useId();
  const { last } = useXpSession();
  const [pour, setPour] = useState(0);
  const seen = useRef({ at: last?.at, level });
  useEffect(() => {
    if (seen.current.at === last?.at && seen.current.level === level) return;
    seen.current = { at: last?.at, level };
    setPour((n) => n + 1);
  }, [last, level]);
  // Above the badges known here, Kick's own picture.
  const tier = TIERS[Math.floor(level / 10)];
  if (!tier && badge) return <span className="gem" style={{ width: size, height: size }}><Img src={badge} /></span>;
  const [path, color, edge, middle] = tier ?? TIERS[TIERS.length - 1];
  const depth = 37 - 34 * (share === null ? 1 : 0.1 + share * 0.84);
  const number = <text x="20" y={middle} textAnchor="middle" dominantBaseline="central" fontSize={level > 99 ? 13 : 17}>{level}</text>;
  return (
    <svg className="gem" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true"
      style={{ "--gem": color, "--gem-edge": edge, "--depth": `${depth}px` } as CSSProperties} data-full={share === null ? "" : undefined}>
      <clipPath id={`${id}s`}><path d={path} /></clipPath>
      <clipPath id={`${id}w`}>{/* A clip takes shapes only, never a group. */}<path className="gem-wave gem-line" d={WAVE} /></clipPath>
      <path className="gem-glass" d={path} />
      {/* A new key plays the pour once more. */}
      <g key={pour} data-pour={pour ? "" : undefined}>
        <g clipPath={`url(#${id}s)`}>
          <g className="gem-depth"><path className="gem-wave gem-back" d={WAVE} /></g>
          <circle className="gem-drop" cx="20" cy="0" r="2.600" />
          <g className="gem-depth"><path className="gem-wave gem-front" d={WAVE} /></g>
        </g>
        <g className="gem-over">{number}</g>
        <g className="gem-under" clipPath={`url(#${id}w)`}>{number}</g>
      </g>
      <path className="gem-rim" d={path} />
    </svg>
  );
}
