import { fmtClock } from "../lib/format";
import { language, t } from "../lib/i18n";
import { fileSize, pauseGrab, recordingOf, stopGrab, toggleRecording, useGrabs } from "../state/grabs";
import { bitrateOf, usePlayer } from "../state/player";
import { usePref } from "../state/prefs";
import { IconButton } from "../ui/common";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { closePanel } from "./panels";
import { Choice, Toggle } from "./settingFields";

const gb = (bits: number) => fileSize((bits / 8) * 3600);

/** Before it starts: what to record. While it runs: how it is going, and the way to end it. */
export function Recorder({ anchor }: { anchor: DOMRect }) {
  const source = usePlayer((s) => s.source);
  const levels = usePlayer((s) => s.levels);
  const running = recordingOf(useGrabs(), source?.channel.slug);
  const height = usePref("recordHeight");
  if (source?.kind !== "live") return null;
  const best = levels[0];
  const heights = [...new Set(levels.slice(1).map((l) => l.height))].filter((h) => h < (best?.height ?? 0));
  const rate = bitrateOf(height);
  const paused = running?.state === "paused";
  return (
    <Popover anchor={anchor} onClose={closePanel} className="recorder" align="center" label={t("Record stream", "Yayını kaydet")}>
      <header className="panel-head">
        <h2>{running ? (paused ? t("Recording paused", "Kayıt duraklatıldı") : t("Recording", "Kaydediliyor")) : t("Record stream", "Yayını kaydet")}</h2>
        <IconButton variant="glyph" icon="close" tip={t("Close", "Kapat")} tipKey="Esc" onClick={closePanel} />
      </header>
      {running ? (
        <div className="rec-now" data-paused={paused ? "" : undefined}>
          <strong className="tnum" role="timer" aria-live="off">{fmtClock(running.seconds)}</strong>
          <span className="tnum">{fileSize(running.bytes)}{running.limit ? ` · ${t(`stops at ${fmtClock(running.limit)}`, `${fmtClock(running.limit)} olunca biter`)}` : ""}</span>
          <p>{running.title || running.slug}</p>
          <div>
            <button type="button" className="btn btn-secondary" onClick={() => pauseGrab(running.id, !paused)}>
              <Icon name={paused ? "play" : "pause"} size={15} />{paused ? t("Resume", "Sürdür") : t("Pause", "Duraklat")}
            </button>
            <button type="button" className="btn rec-stop" autoFocus onClick={() => { stopGrab(running.id); closePanel(); }}>
              <Icon name="stop" size={15} />{t("Finish and save", "Bitir ve kaydet")}
            </button>
          </div>
        </div>
      ) : (
        <div className="rec-setup">
          <div className="set-group"><div>
            <Choice k="recordHeight" stack label={t("Quality", "Kalite")} options={[[0, best ? t(`Source ${best.height}p`, `Kaynak ${best.height}p`) : t("Source", "Kaynak")], ...heights.map((h) => [h, `${h}p`] as const)]} />
            <Choice k="recordLimit" stack label={t("Stop by itself", "Kendiliğinden bitsin")}
              options={[[0, t("At the end", "Yayın bitince")], [1800, t("30 min", "30 dk")], [3600, t("1 h", "1 sa")], [7200, t("2 h", "2 sa")]]} />
            <Toggle k="recordLead" label={t("Include the last 20 seconds", "Son 20 saniyeyi de al")} hint={t("Catches what just happened.", "Az önce olanı kaçırmazsın.")} />
          </div></div>
          <button type="button" className="btn rec-start" autoFocus onClick={() => { toggleRecording(source); closePanel(); }}>
            <Icon name="record" size={16} />{t("Start recording", "Kaydı başlat")}
          </button>
          <small>{rate ? t(`MP4 · about ${gb(rate)} an hour · Videos\\KickFlex`, `MP4 · saatte yaklaşık ${gb(rate)} · ${language === "tr" ? "Videolar" : "Videos"}\\KickFlex`) : t("MP4 · Videos\\KickFlex", "MP4 · Videolar\\KickFlex")}</small>
        </div>
      )}
    </Popover>
  );
}
