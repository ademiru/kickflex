import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { api } from "../api/commands";
import type { Channel } from "../api/types";
import { fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { VideoSurface } from "../shell/VideoSurface";
import { RoomContext, useRooms, type Room } from "../state/chat";
import { applyTemplate, autoDeck, carry, dropDeck, keepDeck, renameDeck, setDeck, sizeDeck, slide, startCarry, togglePanel, useDeck, watch } from "../state/deck";
import { DECK_NAME_MAX, DECKS_MAX, even, has, PANELS, PRESETS, rects, resize, sameDeck, type Deck as Layout, type PanelId, type Rect } from "../state/deckLayout";
import { playLive, setPodcast, usePlayer } from "../state/player";
import { prefs, usePref } from "../state/prefs";
import { Button, IconButton } from "../ui/common";
import { Switch } from "../ui/form";
import { Icon, type IconName } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { Popover } from "../ui/Popover";
import { useStanding } from "./role";
import { ControlPanel } from "./ControlPanel";
import { ChatPanel } from "./ChatPanel";
import { Log, Moderation, People, Stats } from "./ChatTools";
import { EventsPanel } from "./EventStrip";
import { requestKey } from "../state/chatLinks";
import { ClearQueue, RequestList } from "./LinkQueue";
import { RedemptionCount, Redemptions } from "./Redemptions";
import { PanelGrip } from "./PanelGrip";
import "./deck.css";

const INFO: Record<PanelId, { name: string; icon: IconName; about: string }> = {
  chat: { name: t("Chat", "Sohbet"), icon: "chat", about: t("Always open", "Her zaman açık") },
  control: { name: t("Controls", "Kumanda"), icon: "sliders", about: t("Polls, chat rules, rewards, bans, goals and raids", "Anket, sohbet kuralları, ödüller, yasaklar, hedefler ve raid") },
  songs: { name: t("Song requests", "Şarkı istekleri"), icon: "music", about: t("Music links, !sr and song rewards", "Müzik bağlantıları, !istek ve şarkı ödülleri") },
  rewards: { name: t("Reward requests", "Ödül talepleri"), icon: "gift", about: t("Accept or reject channel-point rewards", "Kanal puanı ödüllerini onayla ya da reddet") },
  links: { name: t("Links", "Bağlantılar"), icon: "link", about: t("Every link shared in chat", "Sohbette paylaşılan tüm bağlantılar") },
  events: { name: t("Channel events", "Kanal etkinlikleri"), icon: "bell", about: t("Follows, subs, gifts, KICKs, raids", "Takip, abonelik, hediye, KICKs, baskın") },
  video: { name: t("Stream", "Yayın görüntüsü"), icon: "tv", about: t("Watch the stream here", "Yayını burada izle") },
  mod: { name: t("Moderation", "Moderasyon"), icon: "ban", about: t("Chat modes, bans and timeouts, rules", "Sohbet modları, ban ve susturmalar, kurallar") },
  log: { name: t("Message search", "Mesaj arama"), icon: "search", about: t("Search and filter messages", "Mesajlarda ara ve süz") },
  people: { name: t("People", "Topluluk"), icon: "users", about: t("Who is chatting, by role", "Role göre sohbette yazanlar") },
  stats: { name: t("Chat stats", "Sohbet istatistikleri"), icon: "stats", about: t("Message rate, top chatters, emotes", "Mesaj hızı, en çok yazanlar, emote’lar") },
};

const LAYOUTS: { name: string; deck: Layout }[] = [
  { name: t("Streamer", "Yayıncı"), deck: PRESETS.streamer },
  { name: t("Moderator", "Moderatör"), deck: PRESETS.moderator },
  { name: t("Full desk", "Tam masa"), deck: PRESETS.full },
  { name: t("Chat only", "Yalnız sohbet"), deck: PRESETS.chat },
];

/** A layout in miniature, so a choice shows what it does. */
function Miniature({ deck }: { deck: Layout }) {
  return (
    <span className="deck-mini" aria-hidden="true">
      {deck.map((c, i) => (
        <span key={i} style={{ flexGrow: c.w }}>{c.panels.map((p) => <i key={p.id} data-panel={p.id === "chat" || p.id === "video" ? p.id : undefined} style={{ flexGrow: p.h }} />)}</span>
      ))}
    </span>
  );
}

function NameDeck({ start, label, onName, onClose }: { start: string; label: string; onName: (name: string) => boolean; onClose: () => void }) {
  const [name, setName] = useState(start);
  const [wrong, setWrong] = useState(false);
  return (
    <form className="deck-name" onSubmit={(e) => {
      e.preventDefault();
      if (onName(name)) onClose();
      else setWrong(true);
    }}>
      <input autoFocus value={name} maxLength={DECK_NAME_MAX} placeholder={t("Template name", "Şablon adı")} aria-label={t("Template name", "Şablon adı")} aria-invalid={wrong} spellCheck={false} autoComplete="off"
        onFocus={(e) => e.currentTarget.select()} onChange={(e) => { setName(e.target.value); setWrong(false); }}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }} />
      <Button type="submit" variant="primary" disabled={!name.trim()}>{label}</Button>
      <Button onClick={onClose}>{t("Cancel", "Vazgeç")}</Button>
      {wrong && <p role="alert">{t("This name is already in use.", "Bu ad zaten kullanılıyor.")}</p>}
    </form>
  );
}

/** Ready layouts and your own, the one in use marked. */
function Templates() {
  const deck = useDeck();
  const own = usePref("decks");
  const [naming, setNaming] = useState<{ rename: string | null } | null>(null);
  const mine = own.some((l) => sameDeck(l.deck, deck));
  const tile = (l: { name: string; deck: Layout }, on: boolean) => (
    <button type="button" aria-pressed={on} onClick={() => applyTemplate(l.deck)}><Miniature deck={l.deck} /><span>{l.name}</span></button>
  );
  return (
    <>
      <h3>{t("Templates", "Şablonlar")}</h3>
      <ul className="deck-layouts">
        {LAYOUTS.map((l) => <li key={l.name}>{tile(l, !mine && sameDeck(l.deck, deck))}</li>)}
        {own.map((l) => (
          <li key={`own:${l.name}`}>{tile(l, sameDeck(l.deck, deck))}
            <IconButton variant="glyph" icon="more" tip={t(`Options for ${l.name}`, `${l.name} seçenekleri`)} onClick={(e) => openMenu(e.currentTarget, [
              { label: t("Save the current layout here", "Şu anki düzeni buna kaydet"), icon: "check", disabled: sameDeck(l.deck, deck), onSelect: () => void keepDeck(l.name) },
              { label: t("Rename", "Yeniden adlandır"), icon: "pencil", onSelect: () => setNaming({ rename: l.name }) },
              { label: t("Delete", "Sil"), icon: "trash", danger: true, onSelect: () => dropDeck(l.name) },
            ])} />
          </li>
        ))}
      </ul>
      {naming ? <NameDeck key={naming.rename} start={naming.rename ?? ""} label={t("Save", "Kaydet")} onClose={() => setNaming(null)}
        onName={(name) => naming.rename !== null ? renameDeck(naming.rename, name) : !prefs.get().decks.some((d) => d.name === name.trim()) && keepDeck(name)} />
        : own.length < DECKS_MAX && <button type="button" className="deck-save" onClick={() => setNaming({ rename: null })}><Icon name="plus" size={16} />{t("Save this layout as my template", "Bu düzeni şablonum olarak kaydet")}</button>}
    </>
  );
}

function PanelPicker({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  const deck = useDeck();
  return (
    <Popover anchor={anchor} onClose={onClose} side="bottom" className="deck-picker" label={t("Panels", "Paneller")}>
      <Templates />
      <h3>{t("Panels", "Paneller")}</h3>
      <ul className="deck-panels">
        {PANELS.filter((id) => id !== "chat").map((id) => (
          <li key={id}>
            <Icon name={INFO[id].icon} size={16} />
            <div><b>{INFO[id].name}</b><span>{INFO[id].about}</span></div>
            <Switch on={has(deck, id)} label={INFO[id].name} onChange={() => togglePanel(id)} />
          </li>
        ))}
      </ul>
      <p>{t("Drag a panel by its header to move it, and the lines between panels to resize.", "Paneli başlığından sürükleyerek taşı, aradaki çizgilerden boyutlandır.")}</p>
    </Popover>
  );
}

/** Which panels are open; sits in streamer mode's bar. */
export function PanelsButton() {
  const deck = useDeck();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <Button icon="sliders" aria-pressed={has(deck, "control")} onClick={() => togglePanel("control")}><span>{INFO.control.name}</span></Button>
      <button ref={button} type="button" className="btn btn-secondary" aria-label={t("Panels", "Paneller")} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="multi" size={15} /><span>{t("Panels", "Paneller")}</span>
      </button>
      {open && button.current && <PanelPicker anchor={button.current} onClose={close} />}
    </>
  );
}

function Video({ slug }: { slug: string }) {
  const { data: ch } = useQuery<Channel>(`channel:${slug}`, () => api.channelGet(slug), 60_000);
  const playing = usePlayer((s) => s.source?.channel.slug === slug);
  const podcast = usePref("podcast");
  useEffect(() => {
    if (!ch || !watch.due) return;
    watch.due = false;
    if (ch.live && !playing) playLive(ch);
  }, [ch, playing]);
  if (playing && podcast) return <div className="deck-idle"><Button icon="film" onClick={() => setPodcast(false)}>{t("Show the picture", "Görüntüyü aç")}</Button></div>;
  if (playing) return <VideoSurface slot="stage" className="deck-video" />;
  return (
    <div className="deck-idle">
      {ch?.live ? <Button variant="primary" icon="play" onClick={() => playLive(ch)}>{t("Watch live", "Yayını izle")}</Button>
        : <p>{ch ? t("The channel is offline", "Yayın şu an kapalı") : "…"}</p>}
    </div>
  );
}

function Count({ room, song }: { room: Room; song: boolean }) {
  const n = useStore(room.links, (s) => new Set(s.entries.filter((e) => song ? e.song && !e.opened : e.url !== null).map(requestKey)).size);
  return n > 0 && <span className="panel-count tnum">{fmtInt(n)}</span>;
}

function Body({ id, slug, room }: { id: Exclude<PanelId, "chat">; slug: string; room: Room }): ReactNode {
  switch (id) {
    case "control": return <ControlPanel room={room} slug={slug} />;
    case "songs": return <RequestList room={room} slug={slug} song />;
    case "rewards": return <Redemptions slug={slug} />;
    case "links": return <RequestList room={room} slug={slug} song={false} />;
    case "events": return <EventsPanel room={room} slug={slug} />;
    case "video": return <Video slug={slug} />;
    case "mod": return <div className="chat-tools"><Moderation slug={slug} /></div>;
    case "log": return <div className="chat-tools"><Log slug={slug} /></div>;
    case "people": return <div className="chat-tools"><People slug={slug} /></div>;
    case "stats": return <div className="chat-tools"><Stats slug={slug} /></div>;
  }
}

function Panel({ id, at, slug, room }: { id: PanelId; at: Rect; slug: string | undefined; room: Room }) {
  const held = useStore(carry, (s) => (s.held?.id === id ? s.held : null));
  const { name, icon } = INFO[id];
  // In the hand it stays as it was, only smaller; its place is kept by the slot.
  const style: CSSProperties = held
    ? { left: held.box.x, top: held.box.y, width: held.box.w, height: held.box.h, transformOrigin: `${held.at.x}px ${held.at.y}px`, scale: held.scale }
    : { left: `${at.x}%`, top: `${at.y}%`, width: `${at.w}%`, height: `${at.h}%` };
  return (
    <div className="deck-panel" data-panel={id} data-held={held ? "" : undefined} style={style}>
      {id === "chat" ? <ChatPanel overlay={false} streamer /> : (
        <section aria-label={name}>
          <header onPointerDown={(e) => {
            if (!(e.target as Element).closest("button")) startCarry(e, id);
          }}>
            <PanelGrip id={id} name={name} />
            <Icon name={icon} size={15} />
            <h2>{name}</h2>
            {(id === "songs" || id === "links") && <><Count room={room} song={id === "songs"} /><ClearQueue room={room} song={id === "songs"} /></>}
            {id === "rewards" && slug && <RedemptionCount slug={slug} />}
            <IconButton variant="glyph" icon="x" tip={t("Close panel", "Paneli kapat")} onClick={() => togglePanel(id)} />
          </header>
          {slug && <Body id={id} slug={slug} room={room} />}
        </section>
      )}
    </div>
  );
}

const MIN_WIDTH = 230;
const MIN_HEIGHT = 130;

/** The line between two columns or two panels: drag it, or use the arrow keys. */
function Edge({ x, y, at }: { x: number; y: number | null; at: Rect }) {
  const upright = y === null;
  const move = (el: HTMLElement, from: Layout, px: number) => {
    const box = el.parentElement!;
    const size = upright ? box.clientWidth : box.clientHeight;
    sizeDeck(resize(from, x, y, (px / size) * 100, ((upright ? MIN_WIDTH : MIN_HEIGHT) / size) * 100));
  };
  return (
    <div className="deck-edge" role="separator" tabIndex={0} aria-orientation={upright ? "vertical" : "horizontal"}
      aria-label={t("Resize panels", "Panelleri boyutlandır")} data-upright={upright ? "" : undefined}
      style={{ left: `${at.x}%`, top: `${at.y}%`, ...(upright ? { height: `${at.h}%` } : { width: `${at.w}%` }) }}
      onPointerDown={(e) => {
        const el = e.currentTarget;
        const from = prefs.get().deck;
        const start = upright ? e.clientX : e.clientY;
        el.setPointerCapture(e.pointerId);
        const drag = (ev: PointerEvent) => move(el, from, (upright ? ev.clientX : ev.clientY) - start);
        el.addEventListener("pointermove", drag);
        el.addEventListener("lostpointercapture", () => el.removeEventListener("pointermove", drag), { once: true });
      }}
      onDoubleClick={() => setDeck(even(prefs.get().deck, x, y))}
      onKeyDown={(e) => {
        const by = e.key === (upright ? "ArrowLeft" : "ArrowUp") ? -24 : e.key === (upright ? "ArrowRight" : "ArrowDown") ? 24 : 0;
        if (!by) return;
        e.preventDefault();
        move(e.currentTarget, prefs.get().deck, by);
      }} />
  );
}

const SNAP = { duration: 300, easing: "cubic-bezier(0.3, 1.22, 0.5, 1)" };

/** Slides every panel from where it is seen to where it now stands. */
function useSlide(area: { current: HTMLElement | null }, key: string) {
  const seen = useRef(new Map<string, DOMRect>());
  const run = useRef(new Map<HTMLElement, Animation>());
  const heldId = useStore(carry, (s) => s.held?.id ?? null);
  const wasHeld = useRef<string | null>(null);
  const els = () => [...(area.current?.querySelectorAll<HTMLElement>(":scope > .deck-panel") ?? [])];
  // Read before React moves anything: the state a slide under way is in counts too.
  const before = seen.current;
  const animate = slide.due && !!area.current && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (animate) for (const el of els()) before.set(el.dataset.panel!, el.getBoundingClientRect());
  useLayoutEffect(() => {
    slide.due = false;
    const dropped = wasHeld.current;
    wasHeld.current = heldId;
    for (const el of els()) {
      const id = el.dataset.panel!;
      if (id === heldId) continue;
      run.current.get(el)?.cancel();
      if (id === dropped) el.style.translate = "";
      if (!animate) continue;
      const is = el.getBoundingClientRect();
      const was = before.get(id);
      let frames: Keyframe[];
      if (!was) frames = [{ opacity: 0, transform: "scale(0.94)" }, { opacity: 1, transform: "none" }];
      else {
        const [dx, dy] = [was.left - is.left, was.top - is.top];
        const [gw, gh] = [Math.max(0, is.width - was.width), Math.max(0, is.height - was.height)];
        if (Math.abs(dx) + Math.abs(dy) + gw + gh < 1) continue;
        frames = id === dropped
          ? [{ transformOrigin: "0 0", transform: `translate(${dx}px, ${dy}px) scale(${was.width / is.width})`, zIndex: 20 }, { transformOrigin: "0 0", transform: "none", zIndex: 20 }]
          // What it gains is uncovered, so its content is laid out once.
          : [{ transform: `translate(${dx}px, ${dy}px)`, clipPath: `inset(0 ${gw}px ${gh}px 0)` }, { transform: "none", clipPath: "inset(0)" }];
      }
      const a = el.animate(frames, SNAP);
      run.current.set(el, a);
      a.onfinish = () => run.current.delete(el);
    }
    before.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, heldId]);
}

export function Deck() {
  const area = useRef<HTMLElement>(null);
  const [room] = useRooms();
  const slug = useStore(room.chat, (s) => s.target?.slug);
  const held = useStore(carry, (s) => s.held?.id ?? null);
  const draft = useStore(carry, (s) => s.draft);
  const kept = useDeck();
  const { panels, edges } = rects(draft ?? kept);
  const slot = held && panels.get(held);
  useSlide(area, [...panels].map(([id, r]) => `${id}:${r.x}:${r.y}:${r.w}:${r.h}`).join());
  // From here on this channel's queue and events are kept on disk.
  useEffect(() => room.keep(), [room, slug]);
  const channelId = useStore(room.chat, (s) => s.target?.channelId);
  const standing = useStanding(channelId && slug ? { id: channelId, slug } : null).data;
  const role = standing?.broadcaster ? "streamer" : standing?.moderator ? "moderator" : null;
  useEffect(() => { if (role) autoDeck(role); }, [role]);
  return (
    <RoomContext.Provider value={room}>
      <main ref={area} className="deck">
        {slot && <div className="deck-slot" style={{ left: `${slot.x}%`, top: `${slot.y}%`, width: `${slot.w}%`, height: `${slot.h}%` }} />}
        {PANELS.map((id) => {
          const at = panels.get(id);
          return at && <Panel key={id} id={id} at={at} slug={slug} room={room} />;
        })}
        {!held && edges.map((e) => <Edge key={`${e.x}:${e.y}`} {...e} />)}
      </main>
    </RoomContext.Provider>
  );
}
