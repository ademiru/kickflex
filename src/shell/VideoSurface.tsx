import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { t } from "../lib/i18n";
import { useFrameSamples } from "./FramePreview";
import { player, playVod, registerSlot, setFullscreen, togglePlay, usePlayer, type SlotName } from "../state/player";
import { usePref } from "../state/prefs";
import { Button } from "../ui/common";
import { Icon } from "../ui/Icon";
import { LiveMark, useLiveMark } from "./LiveMark";
import { Podcast } from "./Podcast";
import { Feedback, StatsOverlay, useAwake, VideoControls, wheelVolume } from "./VideoControls";

function StateOverlay({ compact }: { compact?: boolean }) {
  const phase = usePlayer((s) => s.phase);
  const error = usePlayer((s) => s.error);
  const source = usePlayer((s) => s.source);
  const recording = usePlayer((s) => s.recording);
  const [slow, setSlow] = useState(false);

  // Only mention buffering when it lasts; short stalls stay silent.
  useEffect(() => {
    setSlow(false);
    if (phase !== "waiting" && phase !== "loading") return;
    const id = window.setTimeout(() => setSlow(true), 1200);
    return () => window.clearTimeout(id);
  }, [phase]);

  if (phase === "error")
    return (
      <div className="surface-state">
        <Icon name="alert" size={16} />
        <span>{error ?? t("Playback failed", "Oynatılamıyor")}</span>
        {!compact && (
          <Button icon="refresh" onClick={(e) => (e.stopPropagation(), togglePlay())}>
            {t("Try again", "Tekrar dene")}
          </Button>
        )}
      </div>
    );
  if (phase === "ended")
    return (
      <div className="surface-state">
        {source?.kind === "live" ? (
          <>
            <span>{t("Stream ended", "Yayın sona erdi")}</span>
            {recording && (
              <Button variant="primary" icon="play" onClick={(e) => {
                e.stopPropagation();
                void playVod(source.channel, recording);
              }}>
                {t("Watch recording", "Kaydı izle")}
              </Button>
            )}
          </>
        ) : (
          <Button icon="play" onClick={(e) => (e.stopPropagation(), togglePlay())}>
            {t("Replay", "Tekrar oynat")}
          </Button>
        )}
      </div>
    );
  if (phase === "paused")
    return (
      <>
        <div className="surface-paused" aria-hidden="true"><Icon name="pause" size={compact ? 18 : 28} /></div>
        <div className="paused-chip"><Icon name="pause" size={14} />{t("Paused", "Duraklatıldı")}</div>
      </>
    );
  if (slow)
    return <div className="surface-buffering" role="status"><i aria-hidden="true" />{phase === "loading" ? t("Loading", "Yükleniyor") : t("Buffering", "Arabelleğe alınıyor")}</div>;
  return null;
}

/** Offers `host` to the video. Scrolled out of sight, a page's place gives it up and it moves to the corner. */
export function useSlot(slot: SlotName, root: RefObject<HTMLElement | null>, host: RefObject<HTMLElement | null>, on = true) {
  const [inView, setInView] = useState(true);
  useEffect(() => {
    if (slot !== "stage") return;
    const io = new IntersectionObserver(
      ([e]) => setInView((was) => (e.rootBounds ? e.intersectionRatio > (was ? 0.2 : 0.45) : was)),
      { threshold: [0, 0.2, 0.45, 1] },
    );
    io.observe(root.current!);
    return () => io.disconnect();
  }, [slot, root]);
  useLayoutEffect(() => (on && inView ? registerSlot(slot, host.current!) : undefined), [slot, host, on, inView]);
}

/**
 * A place the single <video> can live. The player store moves the element into the
 * highest-priority mounted surface (cinema > stage > mini) without restarting it.
 */
export function VideoSurface({
  slot,
  className,
  children,
  compact,
}: {
  slot: SlotName;
  className?: string;
  children?: ReactNode;
  compact?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  /** Whether it was playing before the first click of a possible pair. */
  const wasPlaying = useRef(false);
  const awake = useAwake(root);
  const ownsVideo = usePlayer(s => s.slot === slot);
  const podcast = usePref("podcast") && ownsVideo;
  const live = useLiveMark(slot);
  useFrameSamples(ownsVideo && !compact && !podcast);

  useSlot(slot, root, host);

  return (
    <div
      ref={root}
      className={`surface ${className ?? ""}`}
      data-podcast={podcast ? "" : undefined}
      data-awake={awake || podcast ? "" : undefined}
      onWheel={slot === "cinema" ? wheelVolume : undefined}
      // A click answers at once; when it turns out to be half of a double click, that one undoes it.
      onClick={(e) => {
        if (e.detail > 1) return;
        wasPlaying.current = player.get().intent;
        togglePlay();
      }}
      onDoubleClick={() => {
        if (player.get().intent !== wasPlaying.current) togglePlay();
        if (slot !== "mini") void setFullscreen(!player.get().fullscreen);
      }}
    >
      <div ref={host} className="surface-video" />
      {/* The full view carries the mark in its own title bar. */}
      {live && !podcast && slot !== "cinema" && <div className="surface-live"><LiveMark /></div>}
      {podcast && <Podcast />}
      <StateOverlay compact={compact} />
      {ownsVideo && <Feedback />}
      {!compact && <StatsOverlay />}
      {!compact && <VideoControls />}
      {children}
    </div>
  );
}
