import { useHoliday } from "../holiday/holiday";
import { SantaHat } from "../holiday/SantaHat";
import { t } from "../lib/i18n";
import { Icon } from "../ui/Icon";
import { Sketch } from "./Sketch";
import { LevelGem } from "./topbar/LevelGem";

export type NoteArtName = "hat" | "channel" | "editor" | "desk" | "level" | "record" | "message" | "settings" | "bar" | "preview" | "rest";

/** What a note talks about, drawn small from the app's own parts. */
export function NoteArt({ name }: { name: NoteArtName }) {
  const holiday = useHoliday();
  return (
    <div className="note-art" data-art={name} aria-hidden="true">
      {name === "hat" && <span className="na-face"><Icon name="kick" size={38} />{holiday && <SantaHat />}</span>}
      {name === "channel" && <span className="na-page"><i><Icon name="play" size={18} /></i><b /><s /><s /><s /></span>}
      {name === "editor" && <span className="na-edit"><i /><b><Icon name="camera" size={18} /></b><s /><s /></span>}
      {name === "desk" && <span className="na-desk"><i /><i data-slot="" /><i /><b><s /><s /></b></span>}
      {name === "level" && [[24, 0.3], [36, 0.55], [45, 0.8]].map(([level, share]) => <LevelGem key={level} level={level} share={share} size={level === 36 ? 88 : 58} />)}
      {name === "record" && <>
        <span className="na-rec"><i />12:45</span>
        <span className="na-file"><Icon name="play" size={18} /><b>MP4</b></span>
      </>}
      {name === "message" && <>
        <span className="na-said"><b>deniz</b> {t("happy new year!", "iyi seneler!")}</span>
        <span className="na-box"><Icon name="emote" size={16} /><span>{t("you too", "sana da")}</span><em><Icon name="sendUp" size={15} /></em></span>
      </>}
      {name === "settings" && <>
        <span className="na-panel"><Sketch video={[4, 6, 38, 24]} chat={[46, 4, 14, 28]} /></span>
        <span className="na-panel"><s data-on="" /><s /><s data-on="" /></span>
      </>}
      {name === "bar" && [0, 1].map((i) => <span key={i} className="na-bar"><b>KICK<em>FLEX</em></b><u /><i /></span>)}
      {name === "preview" && (
        <svg viewBox="0 0 240 110" preserveAspectRatio="xMidYMid slice">
          <defs><clipPath id="na-sharp"><path d="M120 0h120v110H120z" /></clipPath></defs>
          <g shapeRendering="crispEdges">
            <path fill="#31507a" d="M0 0h120v110H0z" /><path fill="#6b82a6" d="M0 34h120v18H0z" /><path fill="#f0c58a" d="M84 18h36v36H84z" /><path fill="#28406a" d="M0 64h24V52h24V40h24v12h24v12h24v46H0z" /><path fill="#1c2e50" d="M0 88h48V76h48v12h24v22H0z" />
          </g>
          <g clipPath="url(#na-sharp)">
            <path fill="#31507a" d="M0 0h240v110H0z" /><path fill="#6b82a6" opacity="0.7" d="M0 40q120-14 240 0v40H0z" /><circle cx="120" cy="37" r="20" fill="#f6cd92" />
            <path fill="#28406a" d="M90 78q30-34 58-18t44-22 48 24v50H90z" /><path fill="#1c2e50" d="M90 92q50-26 86-8t64-12v40H90z" />
          </g>
          <path stroke="#fff" strokeWidth="2" d="M120 0v110" />
        </svg>
      )}
      {name === "rest" && (
        <svg viewBox="0 0 240 110">
          <path className="na-load" d="M18 40C34 24 44 52 58 36S82 30 96 42C112 58 116 84 138 84H222" />
          {[14, 26, 18, 34, 22, 30, 16, 24].map((h, i) => <rect key={i} className="na-sound" x={150 + i * 9} y={50 - h / 2} width="4" height={h} rx="2" />)}
        </svg>
      )}
    </div>
  );
}
