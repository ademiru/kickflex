import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../api/commands";
import type { Channel } from "../api/types";
import { fmtClock, fmtInt, uptime } from "../lib/format";
import { locale, t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { WindowControls } from "../shell/TopBar";
import { audience, lastMinutes, sample, summary, type Sample } from "../state/audience";
import { useRooms, type Room } from "../state/chat";
import type { StreamEvent, Totals } from "../state/chatEvents";
import { prefs, usePref } from "../state/prefs";
import { exitStreamer } from "../state/view";
import { Avatar, Button, IconButton, useNow } from "../ui/common";
import { Icon, type IconName } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { EventsPopover, FILTER, Sprite } from "./EventStrip";
import { useStanding } from "./role";
import { GoalEditor } from "./StreamGoal";
import { StreamInfoPanel } from "./StreamInfoPanel";
import "./streamerBar.css";

const hm = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
const PULSE = 14;

function useSession(room: Room) {
  useStore(room.logVersion, (s) => s.v);
  const now = useNow(15_000);
  const totals = useStore(room.events, (s) => s.totals);
  const since = useStore(room.events, (s) => s.since);
  const waiting = useStore(room.links, (s) => s.entries.filter((e) => e.song && !e.opened).length);
  const { log } = room;
  const minutes = lastMinutes(log.minutes, log.since, now, PULSE);
  // Until a whole minute has passed, the messages so far stand in.
  const rate = now - log.since < 60_000 ? log.minutes[0] ?? 0 : minutes[PULSE - 1];
  return { totals, since, waiting, minutes, rate, messages: log.total, people: log.people.size };
}

/* ---------------------------------------------------------------- what came in */

type Loot = { key: keyof Totals; kind: StreamEvent["a"]["kind"]; name: string; filter: number };
const LOOT: Loot[] = [
  { key: "follows", kind: "follow", name: t("follows", "takip"), filter: FILTER.follows },
  { key: "subs", kind: "sub", name: t("subs", "abone"), filter: FILTER.subs },
  { key: "gifts", kind: "gift", name: t("gifts", "hediye"), filter: FILTER.subs },
  { key: "kicks", kind: "kicks", name: "KICKs", filter: FILTER.kicks },
  { key: "raids", kind: "raid", name: t("raids", "baskın"), filter: FILTER.raids },
];
const KEY: Record<StreamEvent["a"]["kind"], keyof Totals> = { follow: "follows", sub: "subs", resub: "subs", gift: "gifts", kicks: "kicks", raid: "raids" };

/** What each count last rose by, shown for a moment over its picture. */
function useGains(room: Room) {
  const [gains, setGains] = useState<Partial<Record<keyof Totals, { by: number; id: string }>>>({});
  useEffect(() => room.onEvent(({ id, a }) => {
    const by = a.kind === "sub" || a.kind === "resub" || a.kind === "raid" ? 1 : a.amount ?? 1;
    setGains((g) => ({ ...g, [KEY[a.kind]]: { by, id } }));
  }), [room]);
  return gains;
}

/** Messages in each of the last minutes. */
function Pulse({ minutes }: { minutes: number[] }) {
  const top = Math.max(6, ...minutes);
  return (
    <span className="ses-pulse" aria-hidden="true">
      {minutes.map((n, i) => <i key={i} data-now={i === minutes.length - 1 ? "" : undefined} style={{ height: `${Math.max(12, (n / top) * 100)}%` }} />)}
    </span>
  );
}

function Session({ room }: { room: Room }) {
  const { totals, minutes, rate } = useSession(room);
  const gains = useGains(room);
  const [open, setOpen] = useState<{ anchor: HTMLElement; filter: number | null } | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const toggle = (anchor: HTMLElement, filter: number | null) => setOpen(open?.anchor === anchor ? null : { anchor, filter });
  const title = t("This session", "Bu oturum");
  return (
    <>
      <div className="ses" role="group" aria-label={title}>
        {LOOT.map(({ key, kind, name, filter }) => (
          <button key={key} type="button" className="ses-stat" data-loot={kind} data-zero={totals[key] ? undefined : ""} aria-haspopup="dialog"
            aria-label={`${fmtInt(totals[key])} ${name}`} data-tip={t(`See the ${name}`, `${name}: listeyi aç`)} data-tip-side="bottom"
            onClick={(e) => toggle(e.currentTarget, filter)}>
            <Sprite key={gains[key]?.id} fresh={!!gains[key]} />
            <span><b className="tnum">{fmtInt(totals[key])}</b><small>{name}</small></span>
            {gains[key] && <em key={gains[key].id} aria-hidden="true">+{fmtInt(gains[key].by)}</em>}
          </button>
        ))}
        <button type="button" className="ses-stat ses-chat" aria-haspopup="dialog" aria-label={`${title} · ${fmtInt(rate)} ${t("messages a minute", "mesaj/dk")}`}
          data-tip={t("Everything about this session", "Oturumun tamamı")} data-tip-side="bottom" onClick={(e) => toggle(e.currentTarget, null)}>
          <Pulse minutes={minutes} />
          <span><b className="tnum">{fmtInt(rate)}</b><small>{t("msg/min", "mesaj/dk")}</small></span>
          <Icon name="chevronDown" size={12} />
        </button>
      </div>
      {open && (open.filter === null ? <SessionPanel room={room} anchor={open.anchor} onClose={close} />
        : <EventsPopover key={open.filter} room={room} filter={open.filter} anchor={open.anchor} onClose={close} />)}
    </>
  );
}

/* ---------------------------------------------------------------- the session in full */

function Graph({ samples }: { samples: readonly Sample[] }) {
  const [w, h] = [356, 64];
  const counts = samples.map((s) => s.n);
  const [low, high] = [Math.min(...counts), Math.max(...counts)];
  const from = samples[0].at;
  const span = samples[samples.length - 1].at - from || 1;
  // A change of two viewers among thousands must not look like a cliff.
  const room = Math.max(high - low, high * 0.1, 4);
  const points = samples.map((s) => `${(((s.at - from) / span) * w).toFixed(1)},${(h - 6 - ((s.n - low) / room) * (h - 14)).toFixed(1)}`);
  return (
    <svg className="ses-graph" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,${h} ${points.join(" ")} ${w},${h}`} /><polyline points={points.join(" ")} />
    </svg>
  );
}

function AudiencePart() {
  const samples = useStore(audience, (s) => s.samples);
  const hidden = usePref("streamerHideViewers");
  const sum = summary(samples);
  if (!sum) return null;
  const facts: [string, number][] = [[t("Now", "Şimdi"), samples[samples.length - 1].n], [t("Peak", "En yüksek"), sum.peak], [t("Average", "Ortalama"), sum.average]];
  return (
    <section className="ses-audience">
      <h3>{t("Viewers", "İzleyici")}<HideViewers /></h3>
      <dl>{facts.map(([name, n]) => <div key={name}><dt>{name}</dt><dd className="tnum"><Viewers n={n} /></dd></div>)}</dl>
      {!hidden && (samples.length > 2 ? <Graph samples={samples} /> : <p>{t("The graph fills in over the next minutes.", "Grafik birkaç dakika içinde oluşur.")}</p>)}
    </section>
  );
}

function SessionPanel({ room, anchor, onClose }: { room: Room; anchor: HTMLElement; onClose: () => void }) {
  const { totals, since, waiting, messages, people } = useSession(room);
  const [confirm, setConfirm] = useState(false);
  const title = t("This session", "Bu oturum");
  const facts: [IconName, string, number][] = [
    ["chat", t("messages", "mesaj"), messages],
    ["user", t("people chatting", "kişi yazdı"), people],
    ["music", t("songs waiting", "şarkı bekliyor"), waiting],
  ];
  return (
    <Popover anchor={anchor} onClose={onClose} side="bottom" className="session" label={title}>
      <header><h2>{title}</h2><span className="tnum">{t(`since ${hm.format(since)}`, `${hm.format(since)}'dan beri`)}</span></header>
      <AudiencePart />
      <ul className="ses-loot">{LOOT.map(({ key, kind, name }) => (
        <li key={key} data-loot={kind} data-zero={totals[key] ? undefined : ""}><Sprite /><b className="tnum">{fmtInt(totals[key])}</b><span>{name}</span></li>
      ))}</ul>
      <ul className="ses-facts">{facts.map(([icon, name, n]) => <li key={name}><Icon name={icon} size={15} /><b className="tnum">{fmtInt(n)}</b> {name}</li>)}</ul>
      <GoalEditor />
      <footer>
        <p>{t("Counts are kept for 10 hours, even if KickFlex closes.", "Sayılar, KickFlex kapansa bile 10 saat saklanır.")}</p>
        <Button variant="secondary" data-confirm={confirm ? "" : undefined} onBlur={() => setConfirm(false)} onClick={() => {
          if (confirm) room.startSession();
          setConfirm(!confirm);
        }}>{confirm ? t("Reset events and counts?", "Etkinlik ve sayılar sıfırlansın mı?") : t("Start over", "Yeni oturum")}</Button>
      </footer>
    </Popover>
  );
}

/* ---------------------------------------------------------------- on air */

/** Hidden, other digits lie under the blur: the real count can't be read back from a shared screen. */
function Viewers({ n }: { n: number }) {
  const hidden = usePref("streamerHideViewers");
  return hidden ? <span className="veiled" role="img" aria-label={t("hidden", "gizli")}>888</span> : <>{fmtInt(n)}</>;
}

const toggleViewers = () => prefs.set({ streamerHideViewers: !prefs.get().streamerHideViewers });
const hideTip = (hidden: boolean) => hidden ? t("Show the viewer count", "İzleyici sayısını göster") : t("Hide the viewer count", "İzleyici sayısını gizle");

function HideViewers() {
  const hidden = usePref("streamerHideViewers");
  return <IconButton variant="glyph" icon={hidden ? "eyeOff" : "eye"} tip={hideTip(hidden)} onClick={toggleViewers} />;
}

function OnAir({ room }: { room: Room }) {
  const slug = useStore(room.chat, (s) => s.target?.slug ?? null);
  const status = useStore(room.chat, (s) => s.status);
  const { data: ch, reload } = useQuery<Channel>(slug ? `channel:${slug}` : null, () => api.channelGet(slug!), 60_000);
  const now = useNow(1000);
  const standing = useStanding(ch ? { id: ch.id, slug: ch.slug } : null).data;
  const hidden = usePref("streamerHideViewers");
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  const edit = useRef<HTMLButtonElement>(null);
  const staff = !!standing && (standing.broadcaster || standing.moderator);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) reload();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [reload]);
  const live = ch?.live;
  useEffect(() => {
    if (ch?.live) sample(ch.live.id, ch.live.viewers);
  }, [ch]);
  const about = live ? [live.category?.name, live.title].filter(Boolean).join(" · ") : ch ? t("Offline", "Yayın kapalı") : "…";
  const who = <><strong>{ch?.name ?? slug}</strong><span className="onair-about" dir="auto">{about}</span></>;
  return (
    <div className="onair">
      <Avatar src={ch?.avatar ?? null} name={ch?.name ?? slug ?? "?"} size={36} />
      {ch && staff ? (
        <button ref={edit} type="button" className="onair-who" aria-haspopup="dialog" aria-expanded={!!anchor}
          data-tip={t("Title, category, subscribers and ads", "Başlık, kategori, abone ve reklam")} data-tip-side="bottom"
          onClick={() => setAnchor(anchor ? null : edit.current)}><span>{who}</span><Icon name="pencil" size={14} /></button>
      ) : <div className="onair-who" data-tip={live?.title} data-tip-side="bottom"><span>{who}</span></div>}
      {ch && anchor && <StreamInfoPanel ch={ch} owner={!!standing?.broadcaster} anchor={anchor} onClose={close} />}
      {live && (
        <div className="onair-sign tnum">
          <span data-tip={t(`On air for ${uptime(live.startedAt, now)}`, `${uptime(live.startedAt, now)} yayında`)} data-tip-side="bottom"><i>{t("LIVE", "CANLI")}</i>{fmtClock((now - Date.parse(live.startedAt)) / 1000)}</span>
          <button type="button" aria-pressed={hidden} aria-label={`${hidden ? "" : `${fmtInt(live.viewers)} ${t("viewers", "izleyici")} · `}${hideTip(hidden)}`}
            data-tip={hideTip(hidden)} data-tip-side="bottom" onClick={toggleViewers}><Icon name={hidden ? "eyeOff" : "eye"} size={15} /><Viewers n={live.viewers} /></button>
        </div>
      )}
      {status !== "connected" && (
        <button type="button" className="onair-broken" onClick={() => room.retryChat()} data-tip={t("Messages missed meanwhile are fetched once chat is back.", "Bu sırada kaçan mesajlar bağlantı gelince alınır.")} data-tip-side="bottom">
          <Icon name="wifiOff" size={14} /><span>{status === "offline" ? t("Chat offline · Retry", "Sohbet kapalı · Yeniden dene") : t("Connecting to chat", "Sohbete bağlanıyor")}</span>
        </button>
      )}
    </div>
  );
}

export function StreamerBar({ children }: { children: ReactNode }) {
  const [room] = useRooms();
  return (
    <header className="topbar streamer-bar" data-tauri-drag-region>
      <OnAir room={room} />
      <Session room={room} />
      <div className="streamer-end" data-tauri-drag-region>
        {children}
        <Button icon="logout" onClick={exitStreamer} aria-label={t("Exit streamer mode", "Yayıncı modundan çık")} aria-keyshortcuts="Escape"
          data-tip={t("Exit streamer mode", "Yayıncı modundan çık")} data-tip-key="Esc" data-tip-side="bottom"><span>{t("Exit", "Çık")}</span></Button>
        <WindowControls />
      </div>
    </header>
  );
}
