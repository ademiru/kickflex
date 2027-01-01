import { useState } from "react";
import { api, toApiError } from "../api/commands";
import type { Poll, Prediction } from "../api/types";
import { fmtClock, fmtCompact, fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { invalidate, updateQueryData, useQuery } from "../lib/query";
import { createStore, useStore } from "../lib/store";
import { leader, samePoll, shares } from "../state/ask";
import { handleSessionError, useMe } from "../state/auth";
import { prefs, usePref } from "../state/prefs";
import { toast } from "../state/toasts";
import { Button, IconButton, useNow } from "../ui/common";
import { Icon } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { useCanModerate, useChatStanding } from "./role";
import "./chatAsk.css";

const RESULT_MS = 60_000;
const percent = (n: number) => t(`${n}%`, `%${n}`);
const left = (until: string, now: number) => Math.max(0, Math.ceil((Date.parse(until) - now) / 1000));

/** Put away by hand, until the next question. */
const hidden = createStore<{ poll: Poll | null; prediction: string | null }>({ poll: null, prediction: null });
/** Predictions seen running, and when their result came: only those show a result, never an old one. */
const followed = new Map<string, number | null>();

type CardProps = { kind: string; title: string; note: string; lead?: string; onHide: () => void; onEnd?: () => void; children: React.ReactNode };
function Card({ kind, title, note, lead, onHide, onEnd, children }: CardProps) {
  const small = usePref("chatAskSmall");
  return (
    <section className="chat-ask" aria-label={`${kind}: ${title}`}>
      <header>
        <button type="button" aria-expanded={!small} onClick={() => prefs.set({ chatAskSmall: !small })}>
          <Icon name="stats" size={14} /><span dir="auto">{small ? title : kind}</span>{small && lead && <b dir="auto">{lead}</b>}
          <small className="tnum">{note}</small><Icon name="chevronDown" size={12} className={small ? "rot-90" : ""} />
        </button>
        <IconButton variant="glyph" icon="more" tip={t("Options", "Seçenekler")} aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, [
          { label: t("Hide this one", "Bunu gizle"), icon: "eyeOff", onSelect: onHide },
          { label: t("Never show in chat", "Sohbette hiç gösterme"), icon: "x", onSelect: () => {
            prefs.set({ chatAsk: false });
            toast(t("Polls and predictions are hidden. Chat look in Settings brings them back.", "Anket ve tahminler gizlendi. Ayarlar, Sohbet görünümü'nden geri açabilirsin."), { label: t("Undo", "Geri al"), run: () => prefs.set({ chatAsk: true }) });
          } },
          ...(onEnd ? [{ sep: true as const }, { label: t("End the poll for everyone", "Anketi herkes için bitir"), icon: "stop" as const, onSelect: onEnd }] : []),
        ], { align: "end" })} />
      </header>
      {!small && <div className="ca-body"><h3 dir="auto">{title}</h3>{children}</div>}
    </section>
  );
}

function PollCard({ poll, slug, now }: { poll: Poll; slug: string; now: number }) {
  const staff = useCanModerate();
  const key = `poll:${slug}`;
  const votes = poll.options.map((o) => o.votes);
  const part = shares(votes);
  const top = leader(votes);
  const total = votes.reduce((a, b) => a + b, 0);
  const seconds = left(poll.endsAt, now);
  const open = seconds > 0 && poll.voted === null;
  const vote = async (id: number) => {
    updateQueryData<Poll | null>(key, (p) => p && { ...p, voted: id, options: p.options.map((o) => (o.id === id ? { ...o, votes: o.votes + 1 } : o)) });
    try {
      await api.votePoll(slug, id);
    } catch (e) {
      updateQueryData<Poll | null>(key, (p) => p && { ...p, voted: null, options: p.options.map((o) => (o.id === id ? { ...o, votes: Math.max(0, o.votes - 1) } : o)) });
      handleSessionError(e, t("Kick didn't take your vote", "Kick oyunu almadı"));
      invalidate(key);
    }
  };
  const end = () => void api.endPoll(slug).then(() => updateQueryData<Poll | null>(key, () => null), (e) => handleSessionError(e, t("Couldn't end the poll", "Anket kapatılamadı")));
  return (
    <Card kind={t("Poll", "Anket")} title={poll.title} note={seconds ? fmtClock(seconds) : t("Ended", "Bitti")} lead={top >= 0 ? `${poll.options[top].label} ${percent(part[top])}` : undefined}
      onHide={() => hidden.set({ poll })} onEnd={staff ? end : undefined}>
      <div className="ca-options" data-done={seconds ? undefined : ""}>
        {poll.options.map((o, i) => (
          <button key={o.id} type="button" disabled={!open} aria-pressed={poll.voted === o.id} data-top={!seconds && i === top ? "" : undefined} onClick={() => void vote(o.id)}>
            <i aria-hidden="true" style={{ transform: `scaleX(${part[i] / 100})` }} />
            <span dir="auto">{o.label}</span>{poll.voted === o.id && <Icon name="check" size={14} />}<b className="tnum">{percent(part[i])}</b>
          </button>
        ))}
      </div>
      <p className="tnum">{t(`${fmtInt(total)} ${total === 1 ? "vote" : "votes"}`, `${fmtInt(total)} oy`)}{open && <> · {t("Press an option to vote", "Oy vermek için birine bas")}</>}</p>
    </Card>
  );
}

function PredictionCard({ p, slug, now, owner, meId }: { p: Prediction; slug: string; now: number; owner: boolean; meId: number }) {
  const key = `prediction:${slug}`;
  const { data: balance } = useQuery(owner ? null : `points:${slug}:${meId}`, () => api.channelPoints(slug), 30_000);
  const [pick, setPick] = useState<string | null>(null);
  const [amount, setAmount] = useState("100");
  const [busy, setBusy] = useState(false);
  const part = shares(p.outcomes.map((o) => o.points));
  const any = p.outcomes.some((o) => o.points);
  const seconds = left(p.endsAt, now);
  const open = p.state === "open" && seconds > 0;
  const choice = p.bet?.outcome ?? pick;
  const points = /^\d+$/.test(amount) ? Number(amount) : 0;
  const ready = points > 0 && points <= (balance ?? 0) && !busy;
  const winner = p.outcomes.find((o) => o.id === p.winner);
  const name = (id: string) => p.outcomes.find((o) => o.id === id)?.title ?? "";
  const bet = async () => {
    if (!choice || !ready) return;
    setBusy(true);
    try {
      const next = await api.betPrediction(slug, choice, points);
      updateQueryData<Prediction | null>(key, () => next);
      setPick(null);
    } catch (e) {
      if (toApiError(e).kind === "invalid") toast(t("Kick didn't take the bet. Betting may have closed.", "Kick bahsi almadı. Tahmin kapanmış olabilir."));
      else handleSessionError(e, t("Couldn't place the bet", "Puan yatırılamadı"));
      // The answer may have been lost after Kick took it: show what is really there.
      invalidate(key);
    } finally {
      setBusy(false);
      invalidate(`points:${slug}:`);
    }
  };
  const note = open ? fmtClock(seconds) : p.state === "resolved" ? t("Ended", "Bitti") : p.state === "cancelled" ? t("Called off", "İptal") : t("Bets closed", "Tahmin kapandı");
  return (
    <Card kind={t("Prediction", "Tahmin")} title={p.title} note={note} lead={winner?.title} onHide={() => hidden.set({ prediction: p.id })}>
      <div className="ca-options" data-done={winner ? "" : undefined}>
        {p.outcomes.map((o, i) => (
          <button key={o.id} type="button" disabled={!open || owner || busy || (!!p.bet && p.bet.outcome !== o.id)} aria-pressed={choice === o.id} data-top={p.winner === o.id ? "" : undefined}
            onClick={() => setPick(pick === o.id ? null : o.id)}>
            <i aria-hidden="true" style={{ transform: `scaleX(${part[i] / 100})` }} />
            <span dir="auto">{o.title}</span>{p.winner === o.id && <Icon name="check" size={14} />}
            <small className="tnum">{fmtCompact(o.points)}</small><b className="tnum">{any ? percent(part[i]) : "–"}</b>
          </button>
        ))}
      </div>
      {open && !owner && pick && (
        <form className="ca-bet" onSubmit={(e) => { e.preventDefault(); void bet(); }}>
          <input className="tnum" inputMode="numeric" autoFocus value={amount} disabled={busy} aria-label={t("Points to bet", "Yatırılacak puan")} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setAmount(e.target.value.trim())} />
          {[100, 1000].filter((n) => n <= (balance ?? 0)).map((n) => <button key={n} type="button" aria-pressed={points === n} onClick={() => setAmount(String(n))}>{fmtInt(n)}</button>)}
          {!!balance && <button type="button" aria-pressed={points === balance} onClick={() => setAmount(String(balance))}>{t("All", "Hepsi")}</button>}
          <Button type="submit" variant="primary" disabled={!ready}>{p.bet ? t("Add", "Ekle") : t("Bet", "Yatır")}</Button>
        </form>
      )}
      <p className="tnum">{p.bet ? t(`${fmtInt(p.bet.points)} points on ${name(p.bet.outcome)}`, `${name(p.bet.outcome)} için ${fmtInt(p.bet.points)} puan yatırdın`)
        : p.state === "cancelled" ? t("Points were returned", "Puanlar iade edildi") : winner ? t(`${winner.title} won`, `Kazanan: ${winner.title}`)
        : open && !owner ? pick && balance !== undefined ? t(`You have ${fmtInt(balance)} points`, `${fmtInt(balance)} puanın var`) : t("Pick one to bet channel points", "Kanal puanı yatırmak için birini seç")
        : t("Waiting for the result", "Sonuç bekleniyor")}</p>
    </Card>
  );
}

/** The running poll and prediction above the messages, where viewers answer them. */
export function ChatAsk({ slug }: { slug: string }) {
  const me = useMe();
  const standing = useChatStanding();
  const poll = useQuery<Poll | null>(me ? `poll:${slug}` : null, () => api.poll(slug), 60_000).data ?? null;
  const prediction = useQuery<Prediction | null>(me ? `prediction:${slug}` : null, () => api.prediction(slug), 60_000).data ?? null;
  const away = useStore(hidden, (s) => s);
  const now = useNow(poll || prediction ? 1000 : 60_000);
  if (!me) return null;
  const running = prediction?.state === "open" || prediction?.state === "locked";
  if (prediction) {
    if (running) followed.set(prediction.id, null);
    else if (followed.get(prediction.id) === null) followed.set(prediction.id, Date.now());
  }
  const settled = prediction && followed.get(prediction.id);
  return (
    <>
      {poll && Date.parse(poll.goneAt) > now && !samePoll(poll, away.poll) && <PollCard poll={poll} slug={slug} now={now} />}
      {prediction && prediction.id !== away.prediction && (running || (!!settled && now - settled < RESULT_MS)) &&
        <PredictionCard key={prediction.id} p={prediction} slug={slug} now={now} owner={!!standing?.broadcaster} meId={me.id} />}
    </>
  );
}
