import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { LivePreview } from "../ui/LivePreview";
import { PanelEdge } from "../ui/PanelEdge";
import type { FollowedLive, LiveCard } from "../api/types";
import { useDiscoveryStreams } from "../browse/useStreams";
import { useRewards } from "../state/rewards";
import { Tree } from "../holiday/art";
import { useHoliday } from "../holiday/holiday";
import { Snow } from "../holiday/Snow";
import { reordered } from "../lib/arrange";
import { fmtCompact, fmtInt, uptime } from "../lib/format";
import { locale, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { useFollowed } from "../pages/shared";
import { openMulti } from "../multi/state";
import { library, useVisible, type ChannelRef } from "../state/library";
import { liveStatus } from "../state/live";
import { prefs, usePref, type PinSort, type RailPart, type RailPlace } from "../state/prefs";
import { navigate, useRoute, type Route } from "../state/router";
import { channelContext } from "../ui/cards";
import { Avatar, IconButton, Img, Skel } from "../ui/common";
import { Icon } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { useArrange } from "../ui/useArrange";
import { editSidebar, panels } from "./panels";
import { PARTS, PLACES, RailEditor, setShown } from "./RailEditor";
import { findChannels, type Found } from "./railFind";

/* ---------------------------------------------------------------- places */

const ROUTES: Record<RailPlace, Route> = {
  home: { name: "home" }, following: { name: "following" }, categories: { name: "categories" }, clips: { name: "clips" },
  multi: { name: "multi" }, recent: { name: "recent" }, rewards: { name: "rewards" },
};

const LARGE = 2;

/** Taking something out of the sidebar, from the thing itself. */
const partMenu = (id: RailPlace | RailPart, name: string) => (e: MouseEvent<HTMLElement>) => {
  e.preventDefault();
  openMenu(e.currentTarget, [
    { label: t(`Hide ${name}`, `Gizle: ${name}`), icon: "eyeOff", onSelect: () => setShown(id, false) },
    { label: t("Arrange the sidebar", "Kenar çubuğunu düzenle"), icon: "sliders", onSelect: () => { if (panels.get().open?.type !== "sidebar") editSidebar(); } },
  ], { point: { x: e.clientX, y: e.clientY } });
};

/** Where each page stands: the large tiles share a row equally, the rest share the tray. */
function slots(ids: readonly RailPlace[]) {
  return ids.map((_, i) => {
    const large = i < LARGE;
    const b = 1 / (large ? Math.min(LARGE, ids.length) : ids.length - LARGE);
    return { "--a": (large ? i : i - LARGE) * b, "--b": b } as CSSProperties;
  });
}

function Places() {
  const compact = usePref("sidebarCompact");
  const all = usePref("sidebarPlaces");
  const hidden = usePref("sidebarHidden");
  const route = useRoute();
  const { claimable } = useRewards();
  const arrange = useArrange(
    all.filter((id) => !hidden.includes(id)),
    (ids) => prefs.set({ sidebarPlaces: reordered(all, ids as RailPlace[]) }),
    { axis: compact ? "y" : undefined },
  );
  const ids = arrange.shown as RailPlace[];
  if (!ids.length) return <div ref={arrange.box} />;
  const at = slots(ids);
  const heldAt = ids.indexOf(arrange.held as RailPlace);
  return (
    <div className="rail-places" ref={arrange.box} data-rows={ids.length > LARGE ? 2 : 1}>
      {ids.length > LARGE && <i className="rail-tray" />}
      {heldAt >= 0 && <i className="rail-socket" data-wide={heldAt < LARGE ? "" : undefined} style={at[heldAt]} />}
      {ids.map((id, i) => {
        const { icon, name, short } = PLACES[id];
        const wide = i < LARGE;
        const active = route.name === id || (id === "categories" && route.name === "category");
        const ready = id === "rewards" ? claimable : 0;
        return (
          <button
            key={id}
            type="button"
            {...arrange.piece(id)}
            {...arrange.handle(id)}
            className="rk-destination"
            style={at[i]}
            data-wide={wide ? "" : undefined}
            aria-label={ready ? `${name}, ${fmtInt(ready)}` : name}
            data-tip={wide && !compact ? undefined : name}
            data-tip-side={compact ? "right" : "bottom"}
            data-prize-home={id === "rewards" ? "rewards" : undefined}
            aria-current={active ? "page" : undefined}
            onContextMenu={partMenu(id, name)}
            onClick={() => (id === "multi" && !active ? openMulti() : navigate(ROUTES[id]))}
          >
            <Icon name={icon} size={20} />
            {wide && <span className="rail-place">{short}</span>}
            {!!ready && <span className="rail-ready tnum">{ready > 9 ? "9+" : ready}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- channels */

type Stream = Pick<FollowedLive, "title" | "viewers"> & Partial<Pick<LiveCard, "viewersHidden" | "category" | "thumbnail" | "startedAt">>;
type LiveRow = { channel: ChannelRef; stream: Stream };

const audienceOf = (stream: Stream) => stream.viewersHidden
  ? t("Viewer count hidden", "İzleyici sayısı gizli")
  : `${fmtInt(stream.viewers)} ${t(stream.viewers === 1 ? "viewer" : "viewers", "izleyici")}`;

/** The moving picture beside a pointed-at live channel, or its words in a tip when previews are off. */
function usePreview(channel: ChannelRef, stream: Stream | null | undefined, active: boolean) {
  const on = usePref("sidebarPreviews") && !!stream && !active;
  const row = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!anchor) return;
    // Chat scrolls by itself with every message; only the sidebar moves the row.
    const scrolled = (e: Event) => {
      if (e.target instanceof Node && e.target.contains(row.current)) setAnchor(null);
    };
    document.addEventListener("scroll", scrolled, true);
    return () => document.removeEventListener("scroll", scrolled, true);
  }, [anchor]);
  const state = stream ? audienceOf(stream) : stream === null ? t("Offline", "Çevrimdışı") : null;
  const since = stream?.startedAt && Number.isFinite(Date.parse(stream.startedAt)) ? uptime(stream.startedAt) : null;
  return {
    props: {
      ref: row,
      type: "button" as const,
      "aria-current": active ? "page" as const : undefined,
      "aria-label": [channel.name, stream && t("Live", "Canlı"), state].filter(Boolean).join(", "),
      "data-offline": stream === null ? "" : undefined,
      "data-tip": on ? undefined : [channel.name, stream?.title, state].filter(Boolean).join(" · "),
      "data-tip-side": "right",
      onPointerEnter: (e: ReactPointerEvent<HTMLButtonElement>) => {
        if (on && e.pointerType === "mouse" && !e.buttons) setAnchor(e.currentTarget.closest(".sidebar")!.getBoundingClientRect());
      },
      onPointerLeave: () => setAnchor(null),
      onContextMenu: channelContext(channel),
    },
    hide: () => setAnchor(null),
    card: anchor && on && createPortal(
      <div className="rail-preview" aria-hidden="true" style={{
        left: Math.min(anchor.right + 10, innerWidth - 306),
        top: Math.max(8, Math.min((row.current?.getBoundingClientRect().top ?? 0) - 24, innerHeight - 262)),
      }}>
        <div>
          {stream.thumbnail && <img src={stream.thumbnail} alt="" />}
          <LivePreview slug={channel.slug} active sidebar />
        </div>
        <strong>{channel.name}</strong>
        <span>{stream.title}</span>
        <small>{[state, stream.category?.name, since].filter(Boolean).join(" · ")}</small>
      </div>, document.body),
  };
}

const open = (slug: string) => navigate({ name: "channel", slug });

function ChannelRow({ channel, stream, active }: {
  channel: ChannelRef;
  stream: Stream | null | undefined;
  active: boolean;
}) {
  const { props, hide, card } = usePreview(channel, stream, active);
  const slim = usePref("sidebarSlim");
  const viewers = usePref("sidebarViewers");
  const subtitle = slim ? null : stream ? stream.category?.name || stream.title : stream === null ? t("Offline", "Çevrimdışı") : null;
  return (
    <button {...props} className="rk-channel" onPointerDown={hide} onClick={() => open(channel.slug)}>
      <Avatar src={channel.avatar} name={channel.name} size={slim ? 26 : 34} onAir={!!stream} />
      {card}
      <span className="rk-channel-info">
        <strong>{channel.name}</strong>
        {subtitle && <span>{subtitle}</span>}
      </span>
      {viewers && stream && !stream.viewersHidden && <span className="rail-viewers tnum">{fmtCompact(stream.viewers)}</span>}
    </button>
  );
}

/** The busiest live follow, by its picture. */
function Spotlight({ channel, stream, active }: LiveRow & { active: boolean }) {
  const viewers = usePref("sidebarViewers");
  const { props, hide, card } = usePreview(channel, stream, active);
  return (
    <button {...props} className="rk-channel rail-spot" onPointerDown={hide} onClick={() => open(channel.slug)}>
      <Img src={stream.thumbnail ?? null} className="rail-spot-pic" fallback={<span className="rail-spot-pic" />} />
      {card}
      <span className="rail-spot-text">
        <Avatar src={channel.avatar} name={channel.name} size={30} />
        <span className="rk-channel-info">
          <strong>{channel.name}</strong>
          <span>{stream.category?.name || stream.title}</span>
        </span>
        {viewers && !stream.viewersHidden && <span className="rail-viewers tnum">{fmtCompact(stream.viewers)}</span>}
      </span>
    </button>
  );
}

/* ---------------------------------------------------------------- pinned */

const SORT_LABEL: Record<PinSort, string> = {
  added: t("Date added", "Eklenme sırası"),
  manual: t("Custom order", "Özel sıralama"),
  live: t("Live first", "Canlılar önce"),
  name: t("By name", "Ada göre"),
};

const sortMenu = (e: MouseEvent<HTMLElement>) => {
  const sort = prefs.get().pinSort;
  openMenu(e.currentTarget, (Object.keys(SORT_LABEL) as PinSort[]).map((k) => ({
    label: SORT_LABEL[k],
    checked: sort === k,
    onSelect: () => prefs.set({ pinSort: k }),
  })));
};

function Pin({ channel, stream, active, arrange }: {
  channel: ChannelRef;
  stream: Stream | null | undefined;
  active: boolean;
  arrange: ReturnType<typeof useArrange>;
}) {
  const { props, hide, card } = usePreview(channel, stream, active);
  const slim = usePref("sidebarSlim");
  const { onPointerDown, ...handle } = arrange.handle(channel.slug);
  return (
    <button {...props} {...handle} {...arrange.piece(channel.slug)} className="rk-channel rail-pin"
      onPointerDown={(e) => {
        hide();
        onPointerDown(e);
      }}
      onClick={() => open(channel.slug)}>
      <Avatar src={channel.avatar} name={channel.name} size={slim ? 30 : 36} onAir={!!stream} />
      {card}
    </button>
  );
}

function Pins({ pinned, streams, activeSlug }: { pinned: ChannelRef[]; streams: Map<string, Stream>; activeSlug: string | null }) {
  const live = useStore(liveStatus, (s) => s.map);
  const sort = usePref("pinSort");
  const order = useStore(library, (s) => s.pinOrder);
  const list = useMemo(() => {
    if (sort === "added") return pinned;
    if (sort === "manual") {
      const rank = new Map(order.map((slug, i) => [slug, i]));
      return [...pinned].sort((a, b) => (rank.get(a.slug) ?? order.length) - (rank.get(b.slug) ?? order.length));
    }
    return [...pinned].sort((a, b) =>
      (sort === "live" ? Number(!!live[b.slug]?.live) - Number(!!live[a.slug]?.live) : 0) || a.name.localeCompare(b.name, locale));
  }, [live, order, pinned, sort]);
  const arrange = useArrange(list.map((c) => c.slug), (pinOrder) => {
    library.set({ pinOrder });
    prefs.set({ pinSort: "manual" });
  });
  return (
    <div className="rail-shelf" ref={arrange.box}>
      {arrange.shown.map((slug) => {
        const channel = pinned.find((c) => c.slug === slug);
        const info = live[slug];
        return channel && <Pin key={slug} channel={channel} arrange={arrange} active={activeSlug === slug}
          stream={info && !info.live ? null : streams.get(slug) ?? (info && { title: info.title ?? "", viewers: info.viewers })} />;
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- the panel */

const Waiting = () => [0, 1, 2, 3].map((i) => (
  <div key={i} className="rk-channel" aria-hidden="true">
    <Skel w={34} h={34} r={17} />
    <span className="rk-channel-info"><Skel w="66%" h={12} /><Skel w="48%" h={9} /></span>
  </div>
));

const Retry = ({ run }: { run: () => void }) => (
  <button type="button" className="rail-note" onClick={run}>{t("Couldn't load. Try again", "Yüklenemedi. Tekrar dene")}</button>
);

/** Height of a heading; also in sidebar.css. */
const HEAD_PX = 32;

export function Sidebar({ leaving }: { leaving: boolean }) {
  const compact = usePref("sidebarCompact");
  const route = useRoute();
  const activeSlug = route.name === "channel" || route.name === "profile" ? route.slug : null;
  const pinned = useStore(library, (s) => s.pinned);
  const spotlight = usePref("sidebarSpotlight");
  const slim = usePref("sidebarSlim");
  const holiday = useHoliday();
  const canFind = usePref("sidebarFind") && !compact;
  const all = usePref("sidebarParts");
  const hidden = usePref("sidebarHidden");
  const chosen = usePref("sidebarFolded");
  const editing = useStore(panels, (s) => s.open?.type === "sidebar");
  const visible = useVisible();
  const followed = useFollowed();
  const [query, setQuery] = useState("");
  const find = canFind ? query.trim() : "";

  const hasFollows = followed.loading || !!followed.error || !!followed.data?.length;
  const folded = chosen ?? (hasFollows ? ["suggested"] : []);
  const has: Record<RailPart, boolean> = { pins: !!pinned.length, live: hasFollows, suggested: true };
  const arrange = useArrange(
    all.filter((id) => has[id] && !hidden.includes(id)),
    (ids) => prefs.set({ sidebarParts: reordered(all, ids as RailPart[]) }),
    { axis: "y", auto: false },
  );
  const parts = arrange.shown as RailPart[];
  const isOpen = (id: RailPart) => parts.includes(id) && !folded.includes(id);

  // Same language choice and page as the home page; nothing is fetched while it isn't shown.
  const suggesting = isOpen("suggested");
  const popular = useDiscoveryStreams(suggesting);
  const refresh = popular.reload;
  useEffect(() => {
    if (!suggesting) return;
    const id = window.setInterval(() => {
      if (!document.hidden) refresh();
    }, 120_000);
    return () => window.clearInterval(id);
  }, [refresh, suggesting]);

  const { following, streams } = useMemo(() => {
    const following: LiveRow[] = [];
    const streams = new Map<string, Stream>();
    for (const channel of followed.data ?? []) {
      if (!channel.live) continue;
      streams.set(channel.slug, channel.live);
      if (visible.channel({ slug: channel.slug, category: channel.live.category })) following.push({ channel, stream: channel.live });
    }
    return { following, streams };
  }, [followed.data, visible]);
  const suggested = useMemo(() => {
    const known = new Set((followed.data ?? []).map((c) => c.slug));
    return (popular.items ?? []).filter((c) => !known.has(c.slug)).slice(0, 30);
  }, [popular.items, followed.data]);
  const found = useMemo<Found[]>(
    () => find ? findChannels(find, followed.data ?? [], pinned, popular.items ?? []) : [],
    [find, followed.data, pinned, popular.items],
  );

  const row = (channel: ChannelRef, stream: Stream | null | undefined) =>
    <ChannelRow key={channel.slug} channel={channel} stream={stream} active={activeSlug === channel.slug} />;
  const onFindKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && query) {
      e.stopPropagation();
      setQuery("");
    } else if (e.key === "Enter" && find) {
      if (found[0]) open(found[0].channel.slug);
      else navigate({ name: "search", q: find });
      setQuery("");
    }
  };
  const top = !compact && spotlight && following[0]?.stream.thumbnail ? following[0] : null;
  const size = compact ? t("Expand sidebar", "Kenar çubuğunu genişlet") : t("Compact sidebar", "Dar kenar çubuğu");
  const edit = t("Arrange the sidebar", "Kenar çubuğunu düzenle");

  const press = (id: RailPart) => {
    const scroller = arrange.box.current;
    if (!scroller) return;
    // Headings rest at both edges, so a list is seen between the ones before and after it.
    const at = parts.indexOf(id);
    const over = (at + 1) * HEAD_PX;
    const foot = scroller.clientHeight - (parts.length - 1 - at) * HEAD_PX;
    const body = () => document.getElementById(`rail-${id}`);
    const now = body();
    if (now) {
      // What is being read stays where it is when a list above it closes.
      const top = now.offsetTop - scroller.scrollTop;
      const next = scroller.scrollTop - Math.max(0, Math.min(over - top, now.offsetHeight));
      flushSync(() => prefs.set({ sidebarFolded: [...folded, id] }));
      scroller.scrollTop = next;
      return;
    }
    flushSync(() => prefs.set({ sidebarFolded: folded.filter((x) => x !== id) }));
    const opened = body();
    if (opened && opened.offsetTop - scroller.scrollTop > foot * 0.6) scroller.scrollTo({
      top: opened.offsetTop - over,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  };

  const bodies: Record<RailPart, () => ReactNode> = {
    pins: () => <Pins pinned={pinned} streams={streams} activeSlug={activeSlug} />,
    live: () => <>
      {followed.loading && !followed.data && <Waiting />}
      {!!followed.error && !followed.data && <Retry run={followed.reload} />}
      {top && <Spotlight {...top} active={activeSlug === top.channel.slug} />}
      {(top ? following.slice(1) : following).map((r) => row(r.channel, r.stream))}
      {followed.data && !following.length && <p className="rail-empty">{t("Nobody you follow is live right now.", "Takip ettiklerinden şu an yayında olan yok.")}</p>}
      {!!followed.data?.length && (
        <button type="button" className="rail-note" onClick={() => navigate({ name: "following" })}>
          {t(`See all ${fmtInt(followed.data.length)} channels`, `${fmtInt(followed.data.length)} kanalın tümünü gör`)}
        </button>
      )}
    </>,
    suggested: () => <>
      {popular.loading && !popular.items && <Waiting />}
      {!!popular.error && !popular.items && <Retry run={refresh} />}
      {suggested.map((c) => row(c, c))}
    </>,
  };

  return (
    <div className="rail-wrap" data-leaving={leaving ? "" : undefined} inert={leaving} data-compact={compact ? "" : undefined} data-popover-anchor={editing ? "" : undefined}>
      {!compact && <PanelEdge panel="sidebar" side="left" />}
      <nav className="sidebar" lang={locale} aria-label={t("Navigation", "Gezinme")} data-slim={slim ? "" : undefined}>
        {holiday && <Snow per={6_500} />}
        <Places />

        <div className="rail-scroll" ref={arrange.box} data-arranging={arrange.held ? "" : undefined}>
          {find ? (
            <section aria-live="polite" aria-label={t("Results", "Sonuçlar")}>
              {found.map((f) => row(f.channel, f.stream))}
              {!found.length && <p className="rail-empty">{t("Not among your channels.", "Kanalların arasında yok.")}</p>}
              <button type="button" className="rail-note" onClick={() => {
                navigate({ name: "search", q: find });
                setQuery("");
              }}>{t(`Search Kick for “${find}”`, `Kick’te “${find}” ara`)}</button>
            </section>
          ) : parts.map((id, i) => {
            const { icon, name } = PARTS[id];
            const shown = isOpen(id);
            const count = id === "live" ? following.length : 0;
            const tip = shown ? t(`${name}: close`, `${name}: kapat`) : t(`${name}: open`, `${name}: aç`);
            return (
              <Fragment key={id}>
                <div className="rail-head" {...arrange.piece(id)} data-open={shown ? "" : undefined} style={{ "--over": i, "--under": parts.length - 1 - i } as CSSProperties}>
                  <button type="button" {...arrange.handle(id)} aria-expanded={shown} aria-controls={shown ? `rail-${id}` : undefined}
                    aria-label={count ? `${name}, ${fmtInt(count)}` : name} data-tip={compact ? tip : undefined} data-tip-side="right"
                    onContextMenu={partMenu(id, name)} onClick={() => press(id)}>
                    <Icon name={icon} size={compact ? 17 : 15} />
                    <span className="rail-head-name">{name}</span>
                    {!!count && <span className="rail-head-count tnum">{fmtInt(count)}</span>}
                    <Icon name="chevronDown" size={compact ? 9 : 11} className="rail-fold" />
                  </button>
                  {id === "pins" && shown && !compact && pinned.length > 1 && <IconButton variant="glyph" icon="sort" tip={t("Sort", "Sırala")} tipSide="right" onClick={sortMenu} />}
                </div>
                {/* Closed while headings are being moved, so they pass each other as single bricks. */}
                <div hidden={!shown || !!arrange.held}>
                  {shown && <section id={`rail-${id}`} className="rail-list" aria-busy={id === "live" ? followed.loading : id === "suggested" ? popular.loading : undefined} aria-label={name}>{bodies[id]()}</section>}
                </div>
              </Fragment>
            );
          })}
          {holiday && !find && !arrange.held && <div className="rail-tree"><Tree width={compact ? 40 : 100} /></div>}
        </div>

        <div className="rail-foot">
          {canFind && (
            <label className="rail-find">
              <Icon name="search" size={15} />
              <input value={query} spellCheck={false} placeholder={t("Find channel", "Kanal bul")} onChange={(e) => setQuery(e.target.value)} onKeyDown={onFindKey} />
              {query && <button type="button" aria-label={t("Clear", "Temizle")} onClick={() => setQuery("")}><Icon name="x" size={11} /></button>}
            </label>
          )}
          <button type="button" className="rail-size" aria-label={edit} aria-expanded={editing} data-tip={edit} data-tip-side="right" onClick={editSidebar}>
            <Icon name="sliders" size={17} />
          </button>
          <button type="button" className="rail-size" aria-label={size} data-tip={size} data-tip-side="right" onClick={() => prefs.set({ sidebarCompact: !compact })}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <rect x="1.75" y="2.75" width="14.5" height="12.5" rx="2.75" />
              <rect x="4" y="5" width={compact ? 5.5 : 2} height="8" rx="1" fill="currentColor" stroke="none" />
            </svg>
          </button>
        </div>
      </nav>
      {editing && <RailEditor />}
    </div>
  );
}
