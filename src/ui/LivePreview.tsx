import { useEffect, useRef } from "react";
import { api, toApiError } from "../api/commands";
import { fetchQuery } from "../lib/query";
import { loadHls, type HlsModule } from "../player/hls";
import { createIpcLoader } from "../player/ipcLoader";
import { previewLevel } from "../player/previewLevel";
import { player } from "../state/player";
import { usePref } from "../state/prefs";
import "./livePreview.css";

// Only the foreground player tracks latency, bandwidth, viewing credit and history.
const loader = createIpcLoader({});
const RETRIES = 3;
/** Without a new picture for this long, the preview goes to the live edge; the second time it starts over. */
const STALL_MS = 2_500;
/** The wide picture on Home rests while nobody is at the computer, and while something else plays. */
const REST_MS = 60_000;
type Candidate = { ambient: boolean; start: () => () => void };
const visible = new Set<Candidate>();
let owner: Candidate | undefined;
let stop: (() => void) | undefined;
let timer: number | undefined;

/** A settled hover takes priority over the hero. Debounce its return between adjacent cards. */
function choose() {
  let next: Candidate | undefined;
  for (const candidate of visible) if (!next || !candidate.ambient) next = candidate;
  if (owner && !visible.has(owner)) {
    stop?.();
    stop = owner = undefined;
  }
  window.clearTimeout(timer);
  if (!next || next === owner) return;
  const selected = next;
  timer = window.setTimeout(() => {
    stop?.();
    owner = selected;
    stop = selected.start();
  }, next.ambient ? 500 : 180);
}

/** Returns its disposer. `failed` runs at most once, when the picture breaks or takes too long. */
function play({ default: Hls, Events }: HlsModule, host: HTMLElement, url: string, failed: () => void) {
  const video = document.createElement("video");
  video.muted = video.defaultMuted = true;
  video.volume = 0;
  video.playsInline = true;
  video.disablePictureInPicture = true;
  video.disableRemotePlayback = true;
  const hls = new Hls({
    loader, autoStartLoad: false, lowLatencyMode: false, enableWorker: true,
    backBufferLength: 0, maxBufferLength: 6, maxMaxBufferLength: 12,
  });
  hls.config.progressive = true;
  let seen = -1;
  let stalls = 0;
  const watch = window.setInterval(() => {
    if (!("playing" in video.dataset) || document.hidden) return;
    if (video.currentTime !== seen) {
      seen = video.currentTime;
      return;
    }
    if (++stalls > 1) return fail();
    const edge = hls.liveSyncPosition;
    if (edge) video.currentTime = edge;
    hls.startLoad();
    void video.play().catch(() => {});
  }, STALL_MS);
  const fail = () => {
    if (!video.parentNode) return;
    dispose();
    failed();
  };
  const timeout = window.setTimeout(fail, 9_000);
  function dispose() {
    if (!video.parentNode) return;
    window.clearTimeout(timeout);
    window.clearInterval(watch);
    video.remove();
    video.pause();
    hls.destroy();
  }
  video.onplaying = () => {
    window.clearTimeout(timeout);
    video.dataset.playing = "";
    delete host.dataset.loading;
  };
  host.append(video);
  hls.on(Events.ERROR, (_, error) => { if (error.fatal) fail(); });
  hls.on(Events.MANIFEST_PARSED, () => {
    // As sharp as the place it fills. Fixed before loading even the first segment.
    const level = Math.max(0, previewLevel(hls.levels, Math.max(host.offsetHeight, (host.offsetWidth * 9) / 16) * devicePixelRatio));
    hls.startLevel = level;
    hls.loadLevel = level;
    hls.startLoad();
    void video.play().catch(fail);
  });
  hls.attachMedia(video);
  hls.loadSource(url);
  return dispose;
}

/** Place over a poster inside a positioned parent. No media nodes until the hover settles. */
export function LivePreview({ slug, active, ambient = false, beside = false, sidebar = false }: {
  slug: string; active: boolean; ambient?: boolean; sidebar?: boolean;
  /** An ambient one that goes on while another stream is being watched. */
  beside?: boolean;
}) {
  const enabled = usePref(sidebar ? "sidebarPreviews" : "livePreviews");
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const candidate: Candidate = {
      ambient,
      start() {
        let cancelled = false;
        let again: number | undefined;
        let dispose: (() => void) | undefined;
        el.dataset.loading = "";
        // The poster stays underneath; passing failures are retried for a few seconds, an offline channel is not.
        const attempt = (left: number) => {
          const retry = () => {
            if (cancelled) return;
            if (left) again = window.setTimeout(attempt, 700 * 2 ** (RETRIES - left), left - 1);
            else delete el.dataset.loading;
          };
          void Promise.all([
            loadHls(),
            fetchQuery(`playback:${slug}`, () => api.livePlayback(slug), left === RETRIES ? 60_000 : 0),
          ]).then(([engine, url]) => {
            if (cancelled) return;
            if (engine.default.isSupported()) dispose = play(engine, el, url, retry);
            else delete el.dataset.loading;
          }, (error: unknown) => {
            if (toApiError(error).kind !== "notFound") retry();
            else if (!cancelled) delete el.dataset.loading;
          });
        };
        attempt(RETRIES);
        return () => {
          cancelled = true;
          window.clearTimeout(again);
          delete el.dataset.loading;
          dispose?.();
        };
      },
    };
    let inView = false;
    let resting = false;
    let rest: number | undefined;
    const update = () => {
      if (inView && !document.hidden && document.hasFocus() && !(ambient && (resting || (!beside && player.get().source)))) visible.add(candidate);
      else visible.delete(candidate);
      choose();
    };
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= 0.25;
      update();
    }, { threshold: 0.25 });
    observer.observe(el);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("blur", update);
    window.addEventListener("focus", update);
    // Somebody is here: play, and rest again once they have been away for a while.
    const awake = () => {
      window.clearTimeout(rest);
      rest = window.setTimeout(() => {
        resting = true;
        update();
      }, REST_MS);
      if (!resting) return;
      resting = false;
      update();
    };
    const signs = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
    let off: (() => void) | undefined;
    if (ambient) {
      awake();
      for (const sign of signs) window.addEventListener(sign, awake, { passive: true });
      let playing = !!player.get().source;
      off = player.subscribe(() => {
        if (playing === (playing = !!player.get().source)) return;
        update();
      });
    }
    return () => {
      window.clearTimeout(rest);
      for (const sign of signs) window.removeEventListener(sign, awake);
      off?.();
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("blur", update);
      window.removeEventListener("focus", update);
      if (visible.delete(candidate)) choose();
    };
  }, [enabled, active, slug, ambient, beside]);
  return enabled && active ? <span className="live-preview" ref={host} aria-hidden="true" /> : null;
}
