import { useEffect, useId, useMemo, useRef, useState } from "react";
import { api, toApiError } from "../api/commands";
import type { Poll, Prediction } from "../api/types";
import { fmtClock, fmtCompact, fmtInt } from "../lib/format";
import { locale, t } from "../lib/i18n";
import { fetchQuery, invalidate, updateQueryData, useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { chatAnswers, leader, LIMITS, problemOf, shares, splitAsk, tidy, type Ask, type AskKind, type Problem } from "../state/ask";
import { handleSessionError } from "../state/auth";
import type { Room } from "../state/chat";
import { toast } from "../state/toasts";
import { Button, useNow } from "../ui/common";
import { Segmented } from "../ui/form";
import { Icon } from "../ui/Icon";
import { plainText } from "./messageText";
import "./ask.css";

const YES_NO = [t("Yes", "Evet"), t("No", "Hayır")] as const;
const SAID_FOR = 120_000;
const KINDS = [["poll", t("Poll", "Anket")], ["prediction", t("Prediction", "Tahmin")]] as const;
const percent = (n: number) => t(`${n}%`, `%${n}`);
const span = (s: number) => (s < 60 ? t(`${s} s`, `${s} sn`) : t(`${s / 60} min`, `${s / 60} dk`));
const left = (until: string, now: number) => Math.max(0, Math.ceil((Date.parse(until) - now) / 1000));

const problemText = (p: Problem, kind: AskKind) => {
  const l = LIMITS[kind];
  switch (p) {
    case "title": return t("Write the question", "Soruyu yaz");
    case "titleLong": return t(`The question can be ${l.title[1]} characters`, `Soru en çok ${l.title[1]} karakter olabilir`);
    case "few": return t("Add at least two options", "En az iki seçenek ekle");
    case "many": return kind === "prediction" ? t("A prediction has two outcomes", "Tahminde iki seçenek olur") : t(`Up to ${l.options[1]} options`, `En çok ${l.options[1]} seçenek olur`);
    case "same": return t("Two options are the same", "İki seçenek aynı");
    case "optionShort": return t(`Options need ${l.option[0]} characters`, `Seçenekler en az ${l.option[0]} karakter olmalı`);
    case "optionLong": return t(`Options can be ${l.option[1]} characters`, `Seçenekler en çok ${l.option[1]} karakter olabilir`);
  }
};

/** Asked with a second press; anything else calls it off. */
export function SureButton({ name, sure, onSure, disabled, className }: { name: string; sure: string; onSure: () => void; disabled?: boolean; className?: string }) {
  const [armed, setArmed] = useState(false);
  return (
    <Button className={className} disabled={disabled} data-confirm={armed ? "" : undefined} onBlur={() => setArmed(false)} onClick={() => {
      if (armed) onSure();
      setArmed(!armed);
    }}>{armed ? sure : name}</Button>
  );
}

const LETTERS = "ABCDEF";
const lines = (kind: AskKind, options: readonly string[] = []) => [...options, "", ""].slice(0, Math.max(2, Math.min(options.length, LIMITS[kind].options[1])));
const blank = (kind: AskKind): Ask => ({ title: "", options: lines(kind) });

/** The question, then a line for each option: the same bars the chat will fill. */
function Composer({ kind, slug, room, ask, setAsk }: { kind: AskKind; slug: string; room: Room; ask: Ask; setAsk: (a: Ask) => void }) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [seconds, setSeconds] = useState<Record<AskKind, number>>({ poll: 60, prediction: 300 });
  const [busy, setBusy] = useState(false);
  const version = useStore(room.logVersion, (s) => s.v);
  const limits = LIMITS[kind];
  const full = tidy(ask);
  const empty = !full.options.length;
  const problem = problemOf(full, kind);
  const begun = !!full.title || !empty;
  const said = useMemo(() => {
    const recent = room.log.entries.slice(-400).filter((e) => !e.deleted && !e.m.tokens.some((k) => "emote" in k));
    return chatAnswers(recent.map((e) => ({ user: e.m.user.username, text: plainText(e.m.tokens), at: Date.parse(e.m.at) })), Date.now() - SAID_FOR, kind === "poll" ? 4 : 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the log is mutable; `version` says when it changed
  }, [version, kind, room]);
  const ready = !problem && !busy;
  const focus = (n: number) => requestAnimationFrame(() => form.current?.querySelectorAll<HTMLElement>("[data-line]")[n]?.focus());
  const setOption = (i: number, text: string) => setAsk({ ...ask, options: ask.options.map((o, n) => (n === i ? text : o)) });
  const add = () => {
    if (ask.options.length >= limits.options[1]) return;
    setAsk({ ...ask, options: [...ask.options, ""] });
    focus(ask.options.length + 1);
  };
  const fill = (next: Ask) => {
    setAsk({ title: next.title, options: lines(kind, next.options) });
    focus(0);
  };

  const start = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      if (kind === "poll") {
        const poll = await api.startPoll(slug, full.title, full.options, seconds.poll);
        updateQueryData<Poll | null>(`poll:${slug}`, () => poll);
      } else {
        const prediction = await api.startPrediction(slug, full.title, full.options, seconds.prediction);
        updateQueryData<Prediction | null>(`prediction:${slug}`, () => prediction);
      }
      setAsk(blank(kind));
    } catch (e) {
      if (toApiError(e).message.includes("409")) toast(t("One is already running.", "Şu an zaten bir tane sürüyor."));
      else handleSessionError(e, t("Couldn't start it", "Başlatılamadı"));
      // The answer may have been lost after Kick took it: show what is really there.
      invalidate(`${kind}:${slug}`);
    } finally {
      setBusy(false);
    }
  };
  /** Enter goes down the lines and starts from the last one. */
  const next = (e: React.KeyboardEvent, i: number) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Backspace" && i > 0 && !ask.options[i - 1] && ask.options.length > 2) {
      e.preventDefault();
      setAsk({ ...ask, options: ask.options.filter((_, n) => n !== i - 1) });
      focus(i - 1);
      return;
    }
    if (e.key !== "Enter") return;
    e.preventDefault();
    const whole = i === 0 && empty ? splitAsk(ask.title) : null;
    if (whole) fill(whole);
    else if (i < ask.options.length) focus(i + 1);
    else void start();
  };
  return (
    <form ref={form} className="ask-form" aria-busy={busy} onSubmit={(e) => { e.preventDefault(); void start(); }}>
      <textarea data-line="" rows={1} dir="auto" spellCheck={false} value={ask.title} aria-label={t("Question", "Soru")} aria-describedby={`${id}-help`}
        placeholder={kind === "poll" ? t("What shall we play?", "Ne oynayalım?") : t("Will we win this round?", "Bu eli alır mıyız?")}
        onChange={(e) => setAsk({ ...ask, title: e.target.value.replace(/[\r\n]+/g, " ") })}
        onPaste={(e) => {
          const whole = !begun && splitAsk(e.clipboardData.getData("text"));
          if (!whole) return;
          e.preventDefault();
          fill(whole);
        }}
        onKeyDown={(e) => next(e, 0)} />
      <ol className="ask-lines">
        {ask.options.map((o, i) => (
          <li key={i}>
            <i aria-hidden="true">{LETTERS[i]}</i>
            <input data-line="" dir="auto" spellCheck={false} autoComplete="off" value={o} aria-label={t(`Option ${i + 1}`, `${i + 1}. seçenek`)} placeholder={t(`Option ${i + 1}`, `${i + 1}. seçenek`)}
              onChange={(e) => setOption(i, e.target.value)} onKeyDown={(e) => next(e, i + 1)} />
            {ask.options.length > 2 && <button type="button" aria-label={t(`Remove option ${i + 1}`, `${i + 1}. seçeneği kaldır`)} onClick={() => setAsk({ ...ask, options: ask.options.filter((_, n) => n !== i) })}><Icon name="x" size={14} /></button>}
          </li>
        ))}
      </ol>
      <div className="ask-more">
        {ask.options.length < limits.options[1] && <button type="button" onClick={add}><Icon name="plus" size={14} />{t("Add option", "Seçenek ekle")}</button>}
        {empty && <button type="button" onClick={() => setAsk({ ...ask, options: lines(kind, YES_NO) })}>{YES_NO.join(" / ")}</button>}
      </div>
      {said.length > 1 && (
        <button type="button" className="ask-said" onClick={() => fill({ title: full.title || t("Which one?", "Hangisi?"), options: said.map((s) => s.text) })}>
          <Icon name="chat" size={14} /><span>{t("From chat", "Sohbetten")}</span>
          {said.map((s) => <b key={s.text} dir="auto">{s.text}<small className="tnum">{fmtInt(s.n)}</small></b>)}
        </button>
      )}
      <div className="ask-go">
        <Segmented label={t("Open for", "Süre")} value={seconds[kind]} options={limits.seconds.map((s) => [s, span(s)] as const)} onChange={(s) => setSeconds({ ...seconds, [kind]: s })} />
        <Button type="submit" variant="primary" disabled={!ready}>{busy ? t("Starting", "Başlıyor") : t("Start", "Başlat")}</Button>
      </div>
      <p id={`${id}-help`} className="ask-help" role="status">
        {begun && problem ? problemText(problem, kind) : kind === "poll" ? t("It appears above everyone's chat.", "Herkesin sohbetinin üstünde görünür.")
          : t("Viewers bet channel points on one of two outcomes.", "İzleyiciler iki sonuçtan birine kanal puanı yatırır.")}
      </p>
    </form>
  );
}

function Countdown({ seconds, of }: { seconds: number; of: number }) {
  return <span className="ask-time tnum"><i aria-hidden="true"><i style={{ width: `${of ? Math.min(100, (seconds / of) * 100) : 0}%` }} /></i>{fmtClock(seconds)}</span>;
}

function LivePoll({ poll, slug, now, onAgain }: { poll: Poll; slug: string; now: number; onAgain: (ask: Ask) => void }) {
  const [busy, setBusy] = useState(false);
  const votes = poll.options.map((o) => o.votes);
  const part = shares(votes);
  const top = leader(votes);
  const seconds = left(poll.endsAt, now);
  const total = votes.reduce((a, b) => a + b, 0);
  const end = async () => {
    setBusy(true);
    try {
      await api.endPoll(slug);
      updateQueryData<Poll | null>(`poll:${slug}`, () => null);
    } catch (e) {
      handleSessionError(e, t("Couldn't end the poll", "Anket kapatılamadı"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="ask-live" aria-busy={busy}>
      <h4 dir="auto">{poll.title}</h4>
      <ol className="ask-bars" data-done={seconds ? undefined : ""}>
        {poll.options.map((o, i) => (
          <li key={o.id} data-top={i === top ? "" : undefined}>
            <i aria-hidden="true" style={{ width: `${part[i]}%` }} />
            <span dir="auto">{o.label}</span>{!seconds && i === top && <Icon name="check" size={14} />}
            <small className="tnum">{fmtInt(o.votes)}</small><b className="tnum">{percent(part[i])}</b>
          </li>
        ))}
      </ol>
      <footer>
        {seconds ? <Countdown seconds={seconds} of={poll.seconds} /> : <span>{t("Ended", "Bitti")}</span>}
        <span className="tnum">{t(`${fmtInt(total)} ${total === 1 ? "vote" : "votes"}`, `${fmtInt(total)} oy`)}</span>
        {!seconds && <Button onClick={() => onAgain({ title: poll.title, options: poll.options.map((o) => o.label) })}>{t("Ask again", "Yeniden sor")}</Button>}
        <SureButton name={seconds ? t("End", "Bitir") : t("Clear", "Kaldır")} sure={t("Take it down?", "Kaldırılsın mı?")} disabled={busy} onSure={() => void end()} />
      </footer>
    </div>
  );
}

function LivePrediction({ p, slug, now, onAgain, onDone }: { p: Prediction; slug: string; now: number; onAgain: (ask: Ask) => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const part = shares(p.outcomes.map((o) => o.points));
  const total = p.outcomes.reduce((a, o) => a + o.points, 0);
  const seconds = left(p.endsAt, now);
  const closed = p.state === "resolved" || p.state === "cancelled";
  const choosing = p.state === "locked";
  // Kick closes the bets itself when the time is up.
  const overdue = p.state === "open" && seconds === 0;
  useEffect(() => {
    if (!overdue) return;
    const timer = window.setInterval(() => invalidate(`prediction:${slug}`), 3000);
    return () => window.clearInterval(timer);
  }, [overdue, slug]);
  const settle = async (to: "locked" | "resolved" | "cancelled", winner: string | null = null) => {
    setBusy(true);
    try {
      const now = await api.settlePrediction(slug, p.id, to, winner);
      updateQueryData<Prediction | null>(`prediction:${slug}`, () => now);
    } catch (e) {
      handleSessionError(e, t("Couldn't change the prediction", "Tahmin değiştirilemedi"));
      invalidate(`prediction:${slug}`);
    } finally {
      setBusy(false);
      setPicked(null);
    }
  };
  const winner = p.outcomes.find((o) => o.id === p.winner);
  return (
    <div className="ask-live" aria-busy={busy}>
      <h4 dir="auto">{p.title}</h4>
      <div className="ask-split" role="group" aria-label={choosing ? t("Choose the winner", "Kazananı seç") : undefined}>
        {p.outcomes.map((o, i) => (
          <button key={o.id} type="button" disabled={!choosing || busy} aria-pressed={choosing ? picked === o.id : undefined} data-won={p.winner === o.id ? "" : undefined} data-lost={closed && p.winner !== o.id ? "" : undefined}
            onBlur={() => setPicked(null)} onClick={() => (picked === o.id ? void settle("resolved", o.id) : setPicked(o.id))}>
            <span dir="auto">{picked === o.id ? t(`${o.title} won?`, `${o.title} kazandı mı?`) : o.title}</span>
            <b className="tnum">{total ? percent(part[i]) : "–"}</b>
            <small className="tnum">{t(`${fmtCompact(o.points)} points`, `${fmtCompact(o.points)} puan`)}{!!o.rate && ` · 1:${o.rate.toLocaleString(locale, { maximumFractionDigits: 1 })}`}</small>
          </button>
        ))}
      </div>
      <div className="ask-tug" aria-hidden="true"><i style={{ width: `${total ? part[0] : 50}%` }} /><i /></div>
      <footer>
        {p.state === "open" ? <Countdown seconds={seconds} of={p.seconds} />
          : <span>{choosing ? t("Press the outcome that won", "Kazanan sonuca bas") : p.state === "cancelled" ? t("Called off, points returned", "İptal edildi, puanlar iade") : t(`${winner?.title ?? ""} won`, `Kazanan: ${winner?.title ?? ""}`)}</span>}
        {p.state === "open" && <Button disabled={busy || overdue} onClick={() => void settle("locked")}>{t("Close bets", "Tahmini kapat")}</Button>}
        {!closed && <SureButton name={t("Call off", "İptal et")} sure={t("Return the points?", "Puanlar iade edilsin mi?")} disabled={busy} onSure={() => void settle("cancelled")} />}
        {closed && <Button onClick={() => onAgain({ title: p.title, options: p.outcomes.map((o) => o.title) })}>{t("Ask again", "Yeniden sor")}</Button>}
        {closed && <Button onClick={onDone}>{t("New", "Yeni")}</Button>}
      </footer>
    </div>
  );
}

const CHECK_MS = 10_000;
/** Kick tells of every vote; this catches what was missed while disconnected. */
function useLive<T>(key: string, read: () => Promise<T>, running: (data: T) => boolean) {
  const query = useQuery<T>(key, read, CHECK_MS);
  const on = query.data !== undefined && running(query.data);
  useEffect(() => {
    if (!on) return;
    const timer = window.setInterval(() => { if (!document.hidden) fetchQuery(key, read).catch(() => {}); }, CHECK_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `read` only depends on what the key names
  }, [key, on]);
  return query.data;
}

/** Ask the chat: a question and its options start a poll or a prediction, and the same place shows how it goes. */
export function AskChat({ slug, room }: { slug: string; room: Room }) {
  const [kind, setKind] = useState<AskKind>("poll");
  const [drafts, setDrafts] = useState<Record<AskKind, Ask>>({ poll: blank("poll"), prediction: blank("prediction") });
  const setAsk = (ask: Ask) => setDrafts({ ...drafts, [kind]: ask });
  const [done, setDone] = useState<string | null>(null);
  const poll = useLive(`poll:${slug}`, () => api.poll(slug), (p) => !!p);
  const prediction = useLive(`prediction:${slug}`, () => api.prediction(slug), (p) => p?.state === "open" || p?.state === "locked");
  // What was settled before this panel opened is history, not news.
  const [old] = useState(() => new Set<string>());
  const first = useRef(true);
  if (first.current && prediction !== undefined) {
    first.current = false;
    if (prediction && (prediction.state === "resolved" || prediction.state === "cancelled")) old.add(prediction.id);
  }
  const shownPrediction = prediction && !old.has(prediction.id) && done !== prediction.id ? prediction : null;
  const now = useNow(poll || shownPrediction ? 1000 : 60_000);
  const shownPoll = poll && Date.parse(poll.goneAt) > now ? poll : null;
  const running = { poll: !!shownPoll && left(shownPoll.endsAt, now) > 0, prediction: shownPrediction?.state === "open" || shownPrediction?.state === "locked" };
  const [again, setAgain] = useState(false);
  const live = kind === "poll" ? shownPoll : shownPrediction;
  const redo = (next: Ask) => {
    setAsk(next);
    setAgain(true);
  };
  useEffect(() => setAgain(false), [poll?.endsAt, prediction?.id, kind]);
  return (
    <section className="ask">
      <header>
        <div role="tablist" aria-label={t("Ask the chat", "Sohbete sor")}>
          {KINDS.map(([k, name]) => <button key={k} type="button" role="tab" aria-selected={k === kind} onClick={() => setKind(k)}>{name}{running[k] && <i aria-label={t("running", "sürüyor")} />}</button>)}
        </div>
      </header>
      {!live || again ? <Composer key={kind} kind={kind} slug={slug} room={room} ask={drafts[kind]} setAsk={setAsk} />
        : kind === "poll" ? <LivePoll poll={shownPoll!} slug={slug} now={now} onAgain={redo} />
          : <LivePrediction p={shownPrediction!} slug={slug} now={now} onAgain={redo} onDone={() => setDone(shownPrediction!.id)} />}
    </section>
  );
}
