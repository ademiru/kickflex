import { useEffect, useRef, useState } from "react";
import { api } from "../api/commands";
import type { ChannelUser, Me } from "../api/types";
import { t } from "../lib/i18n";
import { fetchQuery } from "../lib/query";
import { Button, IconButton } from "../ui/common";
import { minutesText, modReasons, punish } from "./modActions";
import "./moderate.css";

type Props = {
  slug: string;
  me: Me;
  target: ChannelUser;
  onApplied: (banned: boolean) => void;
};

export function Moderate({ slug, me, target, onApplied }: Props) {
  const [access, setAccess] = useState<"checking" | "allowed" | "denied" | "error">("checking");
  const [action, setAction] = useState<"timeout" | "ban" | null>(null);
  const [lifting, setLifting] = useState(false);

  // Share an in-flight lookup, but never grant controls from a cached role or a chat badge.
  useEffect(() => {
    if (access !== "checking") return;
    let active = true;
    fetchQuery(`chat-role:${slug}:${me.id}`, () => api.channelUser(slug, me.username)).then(
      (actor) => {
        if (active) setAccess(actor.id === me.id && (actor.owner || actor.moderator) ? "allowed" : "denied");
      },
      () => { if (active) setAccess("error"); },
    );
    return () => { active = false; };
  }, [access, slug, me.id, me.username]);

  if (access === "error") return (
    <div className="field-hint" role="status">
      {t("Couldn't check chat permissions.", "Sohbet yetkileri alınamadı.")}{" "}
      <button type="button" className="link" onClick={() => setAccess("checking")}>{t("Retry", "Tekrar dene")}</button>
    </div>
  );
  if (access !== "allowed") return null;

  return (
    <section className="moderate" aria-label={t("Moderation", "Moderasyon")}>
      {action && !target.banned ? (
        <Confirm
          slug={slug}
          username={target.username}
          action={action}
          cancel={() => setAction(null)}
          onApplied={(banned) => {
            setAction(null);
            onApplied(banned);
          }}
        />
      ) : (
        <>
          <span className="field-hint">{t("Moderation", "Moderasyon")} · #{slug}</span>
          <div className="moderate-row">
            {target.banned ? (
              <Button data-action="unban" icon="check" disabled={lifting} onClick={() => {
                setLifting(true);
                void punish(slug, target.username, "unban").then((done) => {
                  setLifting(false);
                  if (done) onApplied(false);
                });
              }}>
                {t("Lift ban or timeout", "Yasağı veya susturmayı kaldır")}
              </Button>
            ) : (
              <>
                <Button data-action="timeout" icon="clock" onClick={() => setAction("timeout")}>{t("Timeout", "Sustur")}</Button>
                <Button data-action="ban" icon="ban" onClick={() => setAction("ban")}>{t("Ban", "Yasakla")}</Button>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}

const TIMES = [1, 5, 10, 60, 1440, 10080];
const MAX_MINUTES = 10080;

/** Both are two presses: what, then a button that names exactly what happens. */
function Confirm({ slug, username, action, cancel, onApplied }: {
  slug: string;
  username: string;
  action: "timeout" | "ban";
  cancel: () => void;
  onApplied: Props["onApplied"];
}) {
  const [minutes, setMinutes] = useState(10);
  const [own, setOwn] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLFormElement>(null);
  const invalid = action === "timeout" && (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES);
  useEffect(() => {
    (root.current?.querySelector<HTMLElement>("[aria-pressed=true]") ?? root.current?.querySelector<HTMLElement>(".mod-chips button"))?.focus({ preventScroll: true });
    root.current?.scrollIntoView({ block: "nearest" });
  }, []);

  async function apply() {
    if (busy || invalid) return;
    setBusy(true);
    const done = await punish(slug, username, action, action === "timeout" ? minutes : null, reason.trim() || null);
    if (done) onApplied(true);
    else setBusy(false);
  }

  return (
    <form ref={root} className="moderate-confirm" data-action={action} aria-busy={busy} onSubmit={(e) => { e.preventDefault(); void apply(); }}>
      <header>
        <IconButton icon="back" variant="glyph" disabled={busy} tip={t("Back", "Geri")} onClick={cancel} />
        <b>{action === "ban" ? t("Ban from chat", "Sohbetten yasakla") : t("For how long?", "Ne kadar süre?")}</b>
      </header>
      {action === "timeout" && (
        <div className="mod-chips mod-times tnum">
          {TIMES.map((n) => <button key={n} type="button" disabled={busy} aria-pressed={!own && minutes === n} onClick={() => { setMinutes(n); setOwn(""); }}>{minutesText(n)}</button>)}
          <label className="moderate-duration" data-wrong={invalid ? "" : undefined} data-tip={t("1 to 10080 minutes", "1 ile 10080 dakika arası")}>
            <input name="minutes" inputMode="numeric" autoComplete="off" value={own} disabled={busy} aria-invalid={invalid} placeholder={t("Other", "Başka")}
              aria-label={t("Timeout in minutes", "Susturma süresi (dakika)")}
              onChange={(e) => {
                const text = e.target.value.replace(/\D/g, "");
                setOwn(text);
                setMinutes(text ? Number(text) : 10);
              }} />
            {t("min", "dk")}
          </label>
        </div>
      )}
      <div className="mod-chips" role="group" aria-label={t("Reason", "Gerekçe")}>
        {modReasons.map((r) => <button key={r} type="button" disabled={busy} aria-pressed={reason === r} onClick={() => setReason(reason === r ? "" : r)}>{r}</button>)}
      </div>
      <input name="reason" className="moderate-reason" disabled={busy} maxLength={255} autoComplete="off"
        aria-label={t("Reason", "Gerekçe")} placeholder={t("Reason, if you like", "İstersen gerekçe yaz")}
        value={reason} onChange={(e) => setReason(e.target.value)} />
      <Button type="submit" data-action="confirm" icon={action === "ban" ? "ban" : "clock"} disabled={busy || invalid}>
        {busy ? t("Applying…", "Uygulanıyor…") : action === "ban" ? t("Ban permanently", "Kalıcı yasakla") : invalid ? t("Time out", "Sustur") : t(`Time out for ${minutesText(minutes)}`, `${minutesText(minutes)} sustur`)}
      </Button>
    </form>
  );
}
