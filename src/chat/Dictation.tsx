import { useEffect, useRef, useState } from "react";
import { api, toApiError } from "../api/commands";
import { language, t } from "../lib/i18n";
import { toast } from "../state/toasts";
import { IconButton } from "../ui/common";
import recorderUrl from "./dictation.worklet.js?worker&url";
import "./dictation.css";

const errors: Record<string, string> = {
  model: t("Couldn't download the voice model. Check your connection and free space.", "Dikte modeli indirilemedi. Bağlantıyı ve boş disk alanını kontrol et."),
  cpu: t("Local dictation needs a newer processor.", "İşlemcin yerel dikteyi desteklemiyor."),
  busy: t("Another draft is being transcribed.", "Başka bir ses kaydı metne çevriliyor."),
  audio: t("Speak for at least half a second.", "En az yarım saniye konuş."),
};

export function Dictation({ onFinish }: { onFinish: (text: string) => void }) {
  const [phase, setPhase] = useState<"opening" | "listening" | "writing">("opening");
  const [seconds, setSeconds] = useState(0);
  const [lang, setLang] = useState(language);
  const selected = useRef(lang);
  const meter = useRef<HTMLCanvasElement>(null);
  const recorder = useRef<AudioWorkletNode | null>(null);
  const finish = useRef(onFinish);
  finish.current = onFinish;

  useEffect(() => {
    let active = true;
    let stream: MediaStream | undefined;
    let audio: AudioContext | undefined;
    const stop = () => {
      recorder.current?.port.close();
      recorder.current = null;
      stream?.getTracks().forEach(track => track.stop());
      stream = undefined;
      void audio?.close();
      audio = undefined;
    };
    const fail = (message: string) => {
      if (!active) return;
      toast(message);
      finish.current("");
    };
    const lost = () => fail(t("Microphone unavailable. Check your input device and permissions.", "Mikrofon kullanılamıyor. Giriş cihazını ve mikrofon iznini kontrol et."));
    const start = async () => {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      if (!active) return stop();
      stream.getAudioTracks()[0].onended = lost;
      audio = new AudioContext({ sampleRate: 16000 });
      await audio.audioWorklet.addModule(recorderUrl);
      if (!active) return;
      const node = new AudioWorkletNode(audio, "draft-recorder", { channelCount: 1, channelCountMode: "explicit" });
      recorder.current = node;
      node.onprocessorerror = lost;
      node.port.onmessage = async ({ data }) => {
        if (!active) return;
        if (!data.samples) {
          setSeconds(data.seconds);
          const ctx = meter.current?.getContext("2d");
          if (ctx) {
            const h = Math.max(2, Math.min(24, Math.sqrt(data.peak) * 28));
            ctx.drawImage(ctx.canvas, -5, 0);
            ctx.clearRect(145, 0, 5, 24);
            ctx.fillStyle = "#53fc18";
            ctx.fillRect(146, 12 - h / 2, 3, h);
          }
          return;
        }
        stop();
        setPhase("writing");
        const pcm: Int16Array = data.samples;
        try {
          const text = await api.chatDictate(new Uint8Array(pcm.buffer, 0, pcm.byteLength), selected.current);
          if (!active) return;
          if (!text) return fail(t("No speech detected. Try again.", "Konuşma algılanmadı. Tekrar dene."));
          finish.current(text);
        } catch (e) {
          fail(errors[toApiError(e).message] ?? t("Couldn't transcribe this recording.", "Ses metne çevrilemedi."));
        }
      };
      audio.createMediaStreamSource(stream).connect(node).connect(audio.destination);
      await audio.resume();
      if (active) setPhase("listening");
    };
    const hide = () => { if (document.hidden) finish.current(""); };
    document.addEventListener("visibilitychange", hide);
    // A development StrictMode probe unmounts immediately. Don't ask for the mic twice.
    queueMicrotask(() => { if (active) void start().catch(lost); });
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", hide);
      stop();
    };
  }, []);

  return <div className="dictation" onKeyDown={e => {
    if (e.key === "Escape") { e.stopPropagation(); onFinish(""); }
  }}>
    <IconButton autoFocus variant="glyph" icon="x" tip={t("Cancel dictation", "Dikteyi iptal et")} onClick={() => onFinish("")} />
    {phase === "listening" ? <>
      <span className="dictation-clock tnum">0:{String(seconds).padStart(2, "0")}</span>
      <canvas ref={meter} width={150} height={24} aria-hidden="true" />
      <button type="button" className="dictation-lang" aria-label={t("Dictation language", "Dikte dili") + `: ${lang}`} onClick={() => {
        selected.current = lang === "tr" ? "en" : "tr";
        setLang(selected.current);
      }}>{lang.toUpperCase()}</button>
      <IconButton variant="glyph" icon="check" tip={t("Add to draft", "Taslağa ekle")} onClick={() => recorder.current?.port.postMessage("finish")} />
    </> : <span role="status">{phase === "opening" ? t("Opening microphone…", "Mikrofon açılıyor…") : t("Transcribing…", "Metne çevriliyor…")}
      {phase === "writing" && <small>{t("First use downloads a 60 MB model.", "İlk kullanımda 60 MB model indirilir.")}</small>}
    </span>}
  </div>;
}
