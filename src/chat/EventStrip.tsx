import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { api } from "../api/commands";
import { fmtInt, fmtSpan } from "../lib/format";
import { locale, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { openUser } from "../shell/panels";
import { signIn, useMe } from "../state/auth";
import { useRooms, type Room } from "../state/chat";
import type { StreamEvent } from "../state/chatEvents";
import { prefs, usePref } from "../state/prefs";
import { EmptyState, useNow } from "../ui/common";
import { Segmented } from "../ui/form";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { activityText, someone, withoutEmoteCodes } from "./activity";
import { useStanding } from "./role";
import "./eventStrip.css";
import { EventCard } from "./EventCard";
import { GoalMeter } from "./StreamGoal";

const hms = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const title = t("Channel events", "Kanal etkinlikleri");
/** More than the widest window holds; the list has them all. */
const MAX_SHOWN = 24;
const COUNT_EVERY = 20_000;

type Kind = StreamEvent["a"]["kind"];
const FILTERS: { label: string; kinds: Kind[] | null }[] = [
  { label: t("All", "Tümü"), kinds: null },
  { label: t("Follows", "Takip"), kinds: ["follow"] },
  { label: t("Subs", "Abonelik"), kinds: ["sub", "resub", "gift"] },
  { label: "KICKs", kinds: ["kicks"] },
  { label: t("Raids", "Baskın"), kinds: ["raid"] },
];

/** Where each kind is in FILTERS. */
export const FILTER = { follows: 1, subs: 2, kicks: 3, raids: 4 };

const isCount = ({ a }: StreamEvent) => a.kind === "follow" && !a.user;
const countText = ({ a }: StreamEvent) => {
  const n = fmtInt(a.amount ?? 0);
  return t(a.amount === 1 ? "1 new follower" : `${n} new followers`, `${n} yeni takipçi`);
};

function useStaff(room: Room) {
  const id = useStore(room.chat, (s) => s.target?.channelId);
  const slug = useStore(room.chat, (s) => s.target?.slug);
  const standing = useStanding(id && slug ? { id, slug } : null).data;
  return !!standing && (standing.broadcaster || standing.moderator);
}

/** Kick names followers only to the channel's staff; for everyone else the rising count stands in. */
function useFollowerCount(room: Room) {
  const slug = useStore(room.chat, (s) => s.target?.slug);
  const staff = useStaff(room);
  useEffect(() => {
    if (!slug || staff) return;
    let alive = true;
    let timer = 0;
    const check = async () => {
      // Minimised, it can wait: the next look catches up.
      const channel = document.hidden ? null : await api.channelGet(slug).catch(() => null);
      if (!alive) return;
      if (channel) room.countFollowers(channel.followers, Date.now());
      timer = window.setTimeout(check, COUNT_EVERY);
    };
    void check();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [room, slug, staff]);
}

/** The event's picture, the same one its card carries. */
export const Sprite = ({ fresh }: { fresh?: boolean }) => <span className="event-sprite" data-fresh={fresh ? "" : undefined} aria-hidden="true" />;

/** The newest comes in at the left and the rest make room for it. */
function useArrival(lane: RefObject<HTMLDivElement | null>, newest: string | undefined) {
  const was = useRef(newest);
  useLayoutEffect(() => {
    if (was.current === newest) return;
    was.current = newest;
    const first = lane.current?.firstElementChild?.firstElementChild as HTMLElement | null | undefined;
    if (!newest || !first || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    lane.current!.animate([{ transform: `translateX(${-first.offsetWidth - 6}px)` }, { transform: "none" }], { duration: 360, easing: "cubic-bezier(0.2, 0, 0, 1)" });
  }, [lane, newest]);
}

/** Pixels a second: slow enough to read a name in passing. */
const FLOW = 36;
/** The newest stand still this long before the rest are brought past. */
const REST = 6000;
const FLOW_GAP = 28;

/**
 * When more happened than fits, the line moves by itself until every event has passed, and begins again at the newest.
 * It waits under the pointer and while it has the focus; the wheel moves it by hand. True while it is too long.
 */
function useFlow(peek: RefObject<HTMLDivElement | null>, lane: RefObject<HTMLDivElement | null>, newest: string | undefined) {
  const [long, setLong] = useState(false);
  const [width, setWidth] = useState(0);
  const started = useRef<{ newest: string | undefined; move: Animation } | null>(null);
  useLayoutEffect(() => {
    const box = peek.current;
    const line = lane.current?.firstElementChild as HTMLElement | null | undefined;
    if (!box || !line) return setLong(false);
    const measure = () => {
      setWidth(line.offsetWidth);
      setLong(line.offsetWidth > box.clientWidth);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    watch.observe(line);
    return () => watch.disconnect();
  }, [peek, lane, newest === undefined]);
  useLayoutEffect(() => {
    const box = peek.current;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!long || !box || !lane.current || still) return;
    const way = width + FLOW_GAP;
    const time = (way / FLOW) * 1000;
    const options = { duration: time, delay: REST, iterations: Infinity };
    const move = lane.current.animate([{ transform: "none" }, { transform: `translateX(${-way}px)` }], options);
    const fade = box.animate([{ "--gone": "0px" }, { "--gone": "24px" }] as Keyframe[], { duration: 400, delay: REST, fill: "both" });
    // Only its length changed: it goes on from where it was.
    const was = started.current;
    if (was && was.newest === newest) move.currentTime = fade.currentTime = was.move.currentTime;
    started.current = { newest, move };
    const hold = () => box.matches(":hover, :focus-within") ? (move.pause(), fade.pause()) : (move.play(), fade.play());
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const at = Math.max(0, Number(move.currentTime ?? 0) - REST) + ((e.deltaY + e.deltaX) / FLOW) * 1000;
      move.currentTime = REST + (((at % time) + time) % time);
      fade.currentTime = REST + 400;
    };
    hold();
    const events = ["pointerenter", "pointerleave", "focusin", "focusout"];
    // The focus has moved on only after focusout.
    const later = () => queueMicrotask(hold);
    events.forEach((name) => box.addEventListener(name, later));
    box.addEventListener("wheel", wheel, { passive: false });
    return () => {
      events.forEach((name) => box.removeEventListener(name, later));
      box.removeEventListener("wheel", wheel);
      const at = move.currentTime;
      move.cancel();
      fade.cancel();
      // Kept for the next one: a cancelled animation forgets its time.
      started.current = { newest, move: { currentTime: at } as Animation };
    };
  }, [peek, lane, long, width, newest]);
  return long;
}

/** One event. It stays lit for the chosen time, then rests until newer ones push it out. */
function Chip({ event: e, now, slug, onList, again }: { event: StreamEvent; now: number; slug: string; onList: () => void; again?: boolean }) {
  const { user } = e.a;
  const age = (Date.now() - e.at) / 1000;
  return (
    <button type="button" className="event-chip" tabIndex={again ? -1 : undefined} data-loot={e.a.kind} style={{ "--age": `${-Math.max(0, age)}s` } as CSSProperties} data-tip={hms.format(e.at)} data-tip-side="bottom"
      onClick={(ev) => user ? openUser(ev.currentTarget, user, slug) : onList()}>
      <Sprite fresh={age < 3 && !again} />
      {isCount(e) ? <b>{countText(e)}</b> : <><b dir="auto">{user ?? someone}</b><span>{activityText(e.a)}</span></>}
      <time className="tnum">{now - e.at < 60_000 ? t("now", "şimdi") : fmtSpan(now - e.at)}</time>
    </button>
  );
}

export function EventStrip() {
  const [room] = useRooms();
  const entries = useStore(room.events, (s) => s.entries);
  const slug = useStore(room.chat, (s) => s.target?.slug) ?? "";
  const seconds = usePref("streamerEventTime");
  const now = useNow();
  useFollowerCount(room);
  const list = useRef<HTMLButtonElement>(null);
  const lane = useRef<HTMLDivElement>(null);
  const peek = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  // A merged rise in followers keeps its id but is news again.
  const key = (e: StreamEvent) => `${e.id}:${e.at}`;
  const newest = entries[0] && key(entries[0]);
  const long = useFlow(peek, lane, newest);
  useArrival(lane, newest);
  const line = (again: boolean) => entries.slice(0, MAX_SHOWN).map((e) => <Chip key={key(e)} event={e} now={now} slug={slug} again={again} onList={() => setOpen(true)} />);
  return (
    <section className="event-strip" aria-label={title} style={{ "--lit": `${seconds}s` } as CSSProperties}>
      <button ref={list} type="button" className="event-all" aria-haspopup="dialog" aria-expanded={open} aria-label={`${title} · ${entries.length}`}
        data-tip={title} data-tip-side="bottom" onClick={() => setOpen(!open)}><Icon name="bell" size={16} />{entries.length > 0 && <b className="tnum">{entries.length}</b>}</button>
      <div ref={peek} className="event-peek" data-long={long ? "" : undefined}>
        {entries.length ? <div ref={lane} className="event-lane"><div>{line(false)}</div>{long && <div aria-hidden="true">{line(true)}</div>}</div>
          : <p>{t("Nothing yet. Follows, subs, gifts, KICKs and raids line up here.", "Henüz bir şey yok. Takip, abonelik, hediye, KICKs ve baskınlar buraya dizilir.")}</p>}
      </div>
      <GoalMeter room={room} />
      {open && list.current && <EventsPopover room={room} anchor={list.current} onClose={close} />}
    </section>
  );
}

/** The list of events, opened on one kind of them if asked. */
export function EventsPopover({ room, filter, anchor, onClose }: { room: Room; filter?: number; anchor: HTMLElement; onClose: () => void }) {
  const entries = useStore(room.events, (s) => s.entries);
  const slug = useStore(room.chat, (s) => s.target?.slug) ?? "";
  return (
    <Popover anchor={anchor} onClose={onClose} side="bottom" className="event-pop" label={title}>
      <EventList entries={entries} slug={slug} staff={useStaff(room)} filter={filter} />
    </Popover>
  );
}

const EventRow = memo(function EventRow({ event, slug }: { event: StreamEvent; slug: string }) {
  const { a, at } = event;
  const more = (a.amount ?? 0) - a.names.length;
  return (
    <li className="event-row">
      <EventCard activity={a} onUser={(anchor, user) => openUser(anchor, user, slug)} time={hms.format(at)}>
        {a.kind === "gift" && (a.amount ?? 0) > 1 && a.names.length > 0 && (
          <details>
            <summary>{t("Recipients", "Hediye alanlar")}</summary>
            {a.names.join(", ")}{more > 0 && t(` and ${fmtInt(more)} more`, ` ve ${fmtInt(more)} kişi daha`)}
          </details>
        )}
        {a.text && <p dir="auto">{withoutEmoteCodes(a.text)}</p>}
      </EventCard>
    </li>
  );
});

function EventList({ entries, slug, staff, filter: first = 0 }: { entries: readonly StreamEvent[]; slug: string; staff: boolean; filter?: number }) {
  const [filter, setFilter] = useState(first);
  const me = useMe();
  const seconds = usePref("streamerEventTime");
  const { kinds } = FILTERS[filter];
  const rows = kinds ? entries.filter((e) => kinds.includes(e.a.kind)) : entries;
  return (
    <div className="event-panel">
      <div className="event-filters" role="group" aria-label={title}>
        {FILTERS.map((f, i) => (
          <button type="button" key={f.label} aria-pressed={i === filter} onClick={() => setFilter(i)}>{f.label}</button>
        ))}
      </div>
      {rows.length ? <ol>{rows.map((e) => <EventRow key={e.id} event={e} slug={slug} />)}</ol> : (
        <EmptyState icon="bell" title={t("Nothing here yet", "Henüz bir şey yok")}
          body={t("Events are listed from the moment you open this chat.", "Etkinlikler bu sohbeti açtığın andan itibaren listelenir.")} />
      )}
      <footer>
        {!staff && (
          <p>{t("Kick shows who followed only to the channel’s owner and moderators.", "Kick, kimin takip ettiğini yalnızca kanal sahibine ve moderatörlere gösterir.")}
            {!me && <button type="button" className="link" onClick={() => void signIn()}>{t("Sign in", "Giriş yap")}</button>}</p>
        )}
        <div>
          <span>{t("New events stay lit", "Yeni etkinlik vurgusu")}</span>
          <Segmented label={t("New events stay lit", "Yeni etkinlik vurgusu")} value={seconds}
            options={[10, 20, 40].map((n) => [n, t(`${n}s`, `${n} sn`)] as const)} onChange={(streamerEventTime) => prefs.set({ streamerEventTime })} />
        </div>
      </footer>
    </div>
  );
}

export function EventsPanel({ room, slug }: { room: Room; slug: string }) {
  const entries = useStore(room.events, (s) => s.entries);
  return <EventList entries={entries} slug={slug} staff={useStaff(room)} />;
}
