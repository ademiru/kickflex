import { fmtClock } from "../lib/format";
import { t } from "../lib/i18n";
import { clearFinished, fileSize, isActive, openFile, pauseGrab, reveal, stopGrab, useGrabs } from "../state/grabs";
import { IconButton } from "../ui/common";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { closePanel } from "./panels";

export function Grabs({ anchor }: { anchor: DOMRect }) {
  const list = useGrabs();
  const finished = list.some((g) => g.state === "done" || g.state === "failed");
  return (
    <Popover anchor={anchor} onClose={closePanel} className="grabs" label={t("Recordings and downloads", "Kayıtlar ve indirmeler")}>
      <header className="panel-head">
        <h2>{t("Saved", "Kaydedilenler")}</h2>
        {finished && (
          <button type="button" className="link" onClick={clearFinished}>
            {t("Clear finished", "Bitenleri kaldır")}
          </button>
        )}
        <IconButton variant="glyph" icon="close" tip={t("Close", "Kapat")} tipKey="Esc" onClick={closePanel} />
      </header>
      <div className="grab-list">
        {list.length === 0 && (
          <div className="panel-empty">
            <Icon name="download" size={22} />
            <p>{t("Recordings, broadcasts and clips you save appear here.", "Kaydettiğin yayınlar, kayıtlar ve klipler burada görünür.")}</p>
          </div>
        )}
        {list.map((g) => {
          const active = isActive(g);
          const status =
            g.state === "failed"
              ? t("Save failed", "Kaydedilemedi")
              : g.state === "finishing" ? t("Finishing the MP4…", "MP4 hazırlanıyor…")
              : `${g.state === "paused" ? t("Paused · ", "Duraklatıldı · ") : ""}${fmtClock(g.seconds)}${g.total && active ? ` / ${fmtClock(g.total)}` : ""} · ${fileSize(g.bytes)}`;
          return (
            <div key={g.id} className="grab" data-live={active && g.kind === "live" ? "" : undefined}>
              {g.state === "done" && g.path ? (
                <button type="button" className="grab-art" aria-label={t(`Watch ${g.title || g.slug}`, `İzle: ${g.title || g.slug}`)} data-tip={t("Watch", "İzle")} onClick={() => openFile(g.path!)}><Icon name="play" size={16} /></button>
              ) : <span className="grab-art"><Icon name={g.state === "failed" ? "rules" : g.kind === "live" ? "record" : "download"} size={16} /></span>}
              <div className="field-text">
                <span className="grab-title">{g.title || g.slug}</span>
                <span className="field-hint tnum">
                  {g.slug} · {status}
                </span>
                {active && g.total && <span className="grab-bar" style={{ ["--p" as string]: String(Math.min(1, g.seconds / g.total)) }} />}
              </div>
              {active && g.state !== "finishing" && (
                <>
                  <IconButton
                    variant="glyph"
                    icon={g.state === "paused" ? "play" : "pause"}
                    tip={g.state === "paused" ? t("Resume", "Sürdür") : t("Pause", "Duraklat")}
                    onClick={() => pauseGrab(g.id, g.state !== "paused")}
                  />
                  <IconButton variant="glyph" icon="stop" tip={g.kind === "clip" ? t("Cancel download", "İndirmeyi iptal et") : t("Stop", "Bitir")} onClick={() => stopGrab(g.id)} />
                </>
              )}
              {g.state === "done" && g.path && (
                <IconButton variant="glyph" icon="folder" tip={t("Show in folder", "Klasörde göster")} onClick={() => reveal(g.path!)} />
              )}
            </div>
          );
        })}
      </div>
    </Popover>
  );
}
