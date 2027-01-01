import { useEffect, useState } from "react";
import { api, toApiError } from "../api/commands";
import type { AdStatus } from "../api/types";
import { fmtInt } from "../lib/format";
import { locale, t } from "../lib/i18n";
import { invalidate, useQuery } from "../lib/query";
import { createStore, useStore } from "../lib/store";
import { openExternal } from "../state/actions";
import { handleSessionError } from "../state/auth";
import { toast } from "../state/toasts";
import { Button, ErrorState, Skel, useNow } from "../ui/common";
import { Segmented } from "../ui/form";
import { Icon } from "../ui/Icon";
import { SureButton } from "./AskChat";
import "./rewards.css";

const DASHBOARD = "https://dashboard.kick.com/stream";
const clock = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
/** The last break started here; the panel may close while it plays. */
const last = createStore<{ slug: string; at: number; seconds: number }>({ slug: "", at: 0, seconds: 0 });

function adError(e: unknown): string | null {
  const { kind, message } = toApiError(e);
  if (message.includes("NOT_LIVE")) return t("Ads can run only while you're live.", "Reklam yalnızca yayındayken başlatılabilir.");
  if (message.includes("NOT_OPTED_IN")) return t("Ads are off for your channel.", "Kanalında reklamlar kapalı.");
  if (message.includes("ADS_BLOCKED") || message.includes("ADS_RESTRICTED")) return t("Kick isn't allowing ads on your channel right now.", "Kick şu an kanalında reklama izin vermiyor.");
  if (message.includes("409")) return t("An ad break is already running.", "Zaten bir reklam arası sürüyor.");
  if (kind === "rateLimited") return t("You've used all ad breaks for now.", "Şimdilik reklam arası hakkın doldu.");
  return null;
}

/** The ad break desk: how many are left, how long, and what plays now. Kick has it for one's own channel only. */
export function AdBreak({ slug, live }: { slug: string; live: boolean }) {
  const { data: ads, error, reload } = useQuery<AdStatus>("ads", () => api.adStatus(), 15_000);
  const [seconds, setSeconds] = useState(15);
  const [busy, setBusy] = useState(false);
  const ran = useStore(last, (s) => s);
  const mine = ran.slug === slug && ran.at > 0;
  const now = useNow(mine ? 1000 : 30_000);
  const left = mine ? Math.min(ran.seconds, Math.ceil((ran.at + ran.seconds * 1000 - now) / 1000)) : 0;
  // Breaks come back by themselves as time passes.
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) reload(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [reload]);
  if (!ads) return error ? <ErrorState compact error={error} onRetry={reload} /> : <><Skel h={48} r={10} /><Skel h={42} r={10} /></>;
  if (!ads.optedIn) return (
    <div className="ad-off">
      <p>{t("Ads are off for your channel. Turn them on in Kick's dashboard, then start breaks from here.", "Kanalında reklamlar kapalı. Kick panelinden aç, araları buradan başlat.")}</p>
      <Button icon="external" onClick={() => openExternal(DASHBOARD)}>{t("Open Kick's dashboard", "Kick panelini aç")}</Button>
    </div>
  );
  const minutes = Math.round(ads.periodSeconds / 60);
  const why = ads.blocked ? t("Kick isn't allowing ads on your channel right now.", "Kick şu an kanalında reklama izin vermiyor.")
    : !live ? t("You can start ads once you're live.", "Yayına girince başlatabilirsin.")
      : ads.remaining === 0 ? t("You've used all breaks for now.", "Şimdilik hakkın doldu.") : null;
  const start = async () => {
    setBusy(true);
    try {
      await api.adBreak(slug, seconds);
      last.set({ slug, at: Date.now(), seconds });
    } catch (e) {
      const text = adError(e);
      if (text) toast(text);
      else handleSessionError(e, t("Couldn't start the ad break", "Reklam arası başlatılamadı"));
    } finally {
      setBusy(false);
      invalidate("ads");
    }
  };
  return (
    <div className="ad-desk" aria-busy={busy}>
      <div className="ad-left">
        <strong className="tnum">{fmtInt(ads.remaining)}<small>/{fmtInt(ads.max)}</small></strong>
        <span>{t("breaks left", "hak kaldı")}<small>{minutes ? t(`Kick gives ${ads.max} every ${minutes} min`, `Kick ${minutes} dakikada ${ads.max} hak verir`) : ""}</small></span>
      </div>
      {left > 0 ? (
        <div className="ad-now" role="status">
          <span><Icon name="tv" size={16} />{t("Ads are playing", "Reklam gösteriliyor")}<b className="tnum">{t(`${left} s`, `${left} sn`)}</b></span>
          <i aria-hidden="true"><i style={{ transform: `scaleX(${left / ran.seconds})` }} /></i>
        </div>
      ) : (
        <div className="ad-go">
          <Segmented label={t("Ad length", "Reklam süresi")} value={seconds} options={[[7, t("7 seconds", "7 saniye")], [15, t("15 seconds", "15 saniye")]]} onChange={setSeconds} />
          <SureButton className="btn-go" name={t("Start ad break", "Reklam arası başlat")} sure={t("Show it to viewers?", "İzleyicilere gösterilsin mi?")} disabled={busy || why !== null} onSure={() => void start()} />
        </div>
      )}
      <p className="ctl-note tnum">{why ?? (mine && left <= 0 ? t(`Last break at ${clock.format(ran.at)}, ${ran.seconds} s`, `Son ara ${clock.format(ran.at)}, ${ran.seconds} sn`) : t("Kick plays a short ad to your viewers. Chat stays open.", "Kick izleyicilere kısa bir reklam gösterir, sohbet açık kalır."))}</p>
    </div>
  );
}
