import { useEffect, useRef } from "react";
import { t } from "../lib/i18n";
import { sourceTitle, usePlayer, video } from "../state/player";
import { openStreamer } from "../state/view";
import { Avatar, Verified } from "../ui/common";

type Capturing = HTMLVideoElement & { captureStream?: () => MediaStream };

/** The real sound, drawn: a copy of the audio is measured and never played, so nothing is rerouted. */
export function Wave({ active }: { active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const source = usePlayer((s) => s.source);
  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Quiet streams fill the height too: everything is measured against the loudest of the last moments.
    let peak = 0.35;
    const draw = (level: (i: number, n: number) => number) => {
      const w = el.clientWidth, h = el.clientHeight, dpr = devicePixelRatio;
      if (!w) return;
      if (el.width !== Math.round(w * dpr)) el.width = Math.round(w * dpr);
      if (el.height !== Math.round(h * dpr)) el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = getComputedStyle(el).color;
      const bar = h > 60 ? 5 : 3, step = bar * 2;
      const n = Math.max(12, Math.floor(w / step)), left = (w - n * step + bar) / 2;
      let loudest = 0;
      for (let i = 0; i < n; i++) {
        // Low voices in the middle, brighter sounds towards both ends.
        const raw = level(Math.abs(i - (n - 1) / 2) * 2, n);
        loudest = Math.max(loudest, raw);
        const v = Math.min(1, raw / peak);
        const tall = Math.max(bar, v * h);
        ctx.globalAlpha = 0.28 + 0.72 * Math.min(1, v * 1.8);
        ctx.beginPath();
        ctx.roundRect(left + i * step, (h - tall) / 2, bar, tall, bar / 2);
        ctx.fill();
      }
      peak = Math.max(0.35, loudest, peak * 0.985);
    };
    draw(() => 0);
    // Resized while paused, the last line would be stretched.
    const ro = new ResizeObserver(() => { if (!active) draw(() => 0); });
    ro.observe(el);
    const stream = active && !still ? (video as Capturing).captureStream?.() : undefined;
    if (!stream) return () => ro.disconnect();
    const audio = new AudioContext();
    const analyser = audio.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.78;
    const data = new Uint8Array(analyser.frequencyBinCount);
    let input: MediaStreamAudioSourceNode | undefined;
    const listen = () => {
      // The picture is not wanted, and copying it would cost what this mode saves.
      for (const track of stream.getVideoTracks()) track.stop();
      if (!stream.getAudioTracks().length) return;
      input?.disconnect();
      input = audio.createMediaStreamSource(stream);
      input.connect(analyser);
    };
    listen();
    stream.addEventListener("addtrack", listen);
    // A timer, not every screen refresh: a fast display would keep the whole page drawing for this.
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      analyser.getByteFrequencyData(data);
      // Speech and most music live below about 8 kHz.
      const top = data.length * 0.36;
      draw((i, n) => (data[Math.floor((i / n) ** 1.4 * top)] / 255) ** 1.5);
    }, 80);
    return () => {
      ro.disconnect();
      window.clearInterval(timer);
      stream.removeEventListener("addtrack", listen);
      for (const track of stream.getTracks()) track.stop();
      void audio.close();
    };
  }, [active, source]);
  return <canvas ref={canvas} className="pod-wave" aria-hidden="true" />;
}

/** What stands where the picture was: who is talking, about what, and the sound itself. */
export function Podcast() {
  const source = usePlayer((s) => s.source);
  const playing = usePlayer((s) => s.phase === "playing");
  if (!source) return null;
  const { channel } = source;
  const label = source.kind === "live" ? t("Live podcast", "Canlı podcast") : source.kind === "vod" ? t("Recording", "Kayıt") : t("Clip", "Klip");
  const open = t(`Go to ${channel.name}'s channel`, `${channel.name} kanalına git`);
  return (
    <div className="podcast">
      <div className="pod-now">
        <button type="button" className="pod-cover" aria-label={open} data-tip={open} onClick={(e) => { e.stopPropagation(); openStreamer(channel.slug); }}>
          <Avatar src={channel.avatar} name={channel.name} size={220} />
        </button>
        <div className="pod-text">
          <span className="pod-kind" data-live={source.kind === "live" ? "" : undefined}>{label}</span>
          <h2>{sourceTitle(source) || channel.name}</h2>
          <button type="button" className="pod-name" data-tip={open} onClick={(e) => { e.stopPropagation(); openStreamer(channel.slug); }}>
            {channel.name}{channel.verified && <Verified size={16} />}
          </button>
        </div>
      </div>
      <Wave active={playing} />
    </div>
  );
}
