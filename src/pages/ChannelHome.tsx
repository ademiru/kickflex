import { useRef, useState } from "react";
import { api } from "../api/commands";
import type { Channel, Vod } from "../api/types";
import { SantaHat } from "../holiday/SantaHat";
import { useHoliday } from "../holiday/holiday";
import { fmtAgo, fmtClock, fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery, type Query } from "../lib/query";
import { useStore } from "../lib/store";
import { openExternal } from "../state/actions";
import { library } from "../state/library";
import { useSlot } from "../shell/VideoSurface";
import { playClip, playLive, playVod, toggleMute, togglePlay, usePlayer, type Source } from "../state/player";
import { prefs, usePref } from "../state/prefs";
import { navigate } from "../state/router";
import { VodTile } from "../ui/cards";
import { Avatar, Carousel, ErrorState, Img, Skel, useNow, Verified } from "../ui/common";
import { Icon } from "../ui/Icon";
import { LivePreview } from "../ui/LivePreview";
import { Clips, HeaderActions, Similar, useChannel, Videos } from "./Channel";
import { ChannelAbout, SOCIAL } from "./ChannelAbout";
import { Page } from "./shared";

type Part = "home" | "about" | "videos" | "clips";
const PARTS: [Part, string][] = [
  ["home", t("Home", "Ana sayfa")],
  ["about", t("About", "Hakkında")],
  ["videos", t("Broadcasts", "Yayınlar")],
  ["clips", t("Clips", "Klipler")],
];

/**
 * The stream across the top of the page. The one being watched plays on here with its sound; otherwise
 * it starts by itself without sound. A click opens it with everything around it.
 */
function OnAir({ ch, live, source, onOpen }: { ch: Channel; live: NonNullable<Channel["live"]>; source: Source | null; onOpen: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const podcast = usePref("podcast");
  const mine = source?.kind === "live";
  const phase = usePlayer((s) => s.phase);
  const intent = usePlayer((s) => s.intent);
  const quiet = usePref("muted") || !mine;
  useSlot("stage", root, host, mine && !podcast);
  // Until the real one has a picture, the silent one stays under it.
  const ready = mine && phase !== "idle" && phase !== "loading";
  const sound = quiet ? t("Turn the sound on", "Sesi aç") : t("Mute", "Sesi kapat");
  const hold = intent ? t("Pause", "Duraklat") : t("Play", "Oynat");
  return (
    <div ref={root} className="home-cover" data-live="">
      <Img src={live.thumbnail} />
      <LivePreview slug={ch.slug} active={!ready && !podcast} ambient beside />
      <div ref={host} className="surface-video" data-ready={ready && !podcast ? "" : undefined} />
      <button type="button" className="home-open" aria-label={`${t("Watch live", "Yayını izle")}: ${live.title}`} onClick={onOpen} />
      <div className="home-air">
        <div>
          <p className="tnum">{[live.category?.name, `${fmtInt(live.viewers)} ${t(live.viewers === 1 ? "viewer" : "viewers", "izleyici")}`].filter(Boolean).join(" · ")}</p>
          <strong>{live.title}</strong>
        </div>
        {mine && <button type="button" className="home-round" aria-label={hold} data-tip={hold} onClick={togglePlay}><Icon name={intent ? "pause" : "play"} size={18} /></button>}
        <button type="button" className="home-round" aria-label={sound} data-tip={sound} onClick={() => {
          if (!mine) playLive(ch);
          if (mine || prefs.get().muted) toggleMute();
        }}><Icon name={quiet ? "volumeOff" : "volume"} size={18} /></button>
        <button type="button" className="home-go" onClick={onOpen}>{t("Watch live", "Yayını izle")}</button>
      </div>
    </div>
  );
}

/** What to watch here first: the latest broadcast, who this is in a few words, and the broadcasts before it. */
function Hub({ ch, videos, onPlay, onPart }: { ch: Channel; videos: Query<Vod[]>; onPlay: (v: Vod) => void; onPart: (part: Part) => void }) {
  const now = useNow();
  const progress = useStore(library, (s) => s.progress);
  // Kick lists the broadcast that is still going on as well; that one is at the top of the page.
  const [first, ...rest] = videos.data ?? [];
  const seen = (v: Vod) => {
    const p = progress[v.id];
    return p && p.t > 10 && p.t < p.d - 30 ? p.t / p.d : null;
  };
  const words = !!ch.bio || ch.socials.length > 0 || ch.recentCategories.length > 0;
  return (
    <>
      <div className="hub" data-alone={first && words ? undefined : ""}>
        {videos.loading && !videos.data ? <Skel h={300} r={14} /> : first && (
          <button type="button" className="hub-last" onClick={() => onPlay(first)}>
            <Img src={first.thumbnail} fallback={<Icon name="film" size={32} />} />
            <span className="hub-last-text">
              <small className="tnum">{t("Latest broadcast", "Son yayın")} · {fmtAgo(first.startedAt, now)}</small>
              <strong>{first.title || t("Untitled broadcast", "Adsız yayın")}</strong>
              <span className="tnum">{[first.category?.name, fmtClock(first.durationMs / 1000), `${fmtInt(first.views)} ${t(first.views === 1 ? "view" : "views", "izlenme")}`].filter(Boolean).join(" · ")}</span>
            </span>
            <span className="hub-play"><Icon name="play" size={24} /></span>
            {seen(first) !== null && <i style={{ width: `${seen(first)! * 100}%` }} />}
          </button>
        )}
        {words && (
          <div className="hub-side">
            {(ch.bio || ch.socials.length > 0) && (
              <section>
                <header><h2>{t("About", "Hakkında")}</h2><button type="button" className="link" onClick={() => onPart("about")}>{t("Read all", "Tümünü oku")}</button></header>
                {ch.bio && <p>{ch.bio}</p>}
                {ch.socials.length > 0 && (
                  <div className="hub-social">
                    {ch.socials.map((s) => (
                      <button key={s.platform} type="button" className="social" data-platform={s.platform} aria-label={`${SOCIAL[s.platform].name}: ${s.handle}`} data-tip={s.handle} onClick={() => openExternal(s.url)}>
                        <Icon name={SOCIAL[s.platform].icon} size={18} />
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}
            {ch.recentCategories.length > 0 && (
              <section>
                <header><h2>{t("Streams lately", "Son yayınladıkları")}</h2></header>
                <div className="hub-cats">
                  {ch.recentCategories.slice(0, 4).map((c) => (
                    <button key={c.id} type="button" aria-label={c.name} data-tip={c.name} onClick={() => navigate({ name: "category", slug: c.slug })}><Img src={c.thumbnail} /></button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
      {rest.length > 0 && (
        <Carousel title={t("Past broadcasts", "Geçmiş yayınlar")} className="carousel-video">
          {rest.slice(0, 16).map((v) => <VodTile key={v.id} vod={v} progress={seen(v)} onPlay={() => onPlay(v)} />)}
        </Carousel>
      )}
    </>
  );
}

/** The channel itself, as on Kick: its cover, who it is, what it has. A stream that is playing goes on beside it. */
export function ChannelHome({ slug }: { slug: string }) {
  const q = useChannel(slug);
  const ch = q.data;
  const videos = useQuery<Vod[]>(`videos:${slug}`, () => api.channelVideos(slug), 2 * 60_000);
  const source = usePlayer((s) => (s.source?.channel.slug === slug ? s.source : null));
  const holiday = useHoliday();
  const now = useNow();
  const [part, setPart] = useState<Part>("home");
  if (q.error && !ch) return <Page><ErrorState error={q.error} onRetry={q.reload} /></Page>;
  if (!ch) {
    return (
      <article className="page home-page" aria-busy="true">
        <div className="home-cover" />
        <div className="home-who"><Skel w={112} h={112} r={56} /><Skel w="30%" h={28} /></div>
      </article>
    );
  }

  const latest = videos.data?.[0] ?? null;
  const watch = () => navigate({ name: "channel", slug });
  const all = part === "home";
  const play = (v: Vod) => { void playVod(ch, v); watch(); };
  return (
    <article className="page home-page">
      {ch.live ? <OnAir ch={ch} live={ch.live} source={source} onOpen={watch} />
        : <div className="home-cover" data-bare={ch.banner ?? ch.offlineImage ? undefined : ""}><Img src={ch.banner ?? ch.offlineImage ?? latest?.thumbnail ?? null} /></div>}
      <header className="home-who">
        <Avatar src={ch.avatar} name={ch.name} size={112} onAir={!!ch.live}>{holiday && <SantaHat />}</Avatar>
        <div>
          <h1>{ch.name}{ch.verified && <Verified size={22} />}</h1>
          <p className="tnum">
            {fmtInt(ch.followers)} {t(ch.followers === 1 ? "follower" : "followers", "takipçi")}
            {!ch.live && latest && ` · ${t("last live", "son yayın")} ${fmtAgo(latest.startedAt, now)}`}
          </p>
        </div>
        <HeaderActions ch={ch} source={source} latest={latest} />
      </header>
      <div className="home-parts" role="group" aria-label={t("Channel sections", "Kanal bölümleri")}>
        {PARTS.map(([id, label]) => <button key={id} type="button" aria-pressed={part === id} onClick={() => setPart(id)}>{label}</button>)}
      </div>
      <div className="home-body" key={part}>
        {all && <Hub ch={ch} videos={videos} onPlay={play} onPart={setPart} />}
        {part === "about" && <ChannelAbout ch={ch} bare />}
        {part === "videos" && <Videos videos={videos} onPlay={play} />}
        {(all || part === "clips") && <Clips ch={ch} onPlay={(c) => { void playClip(ch, c); watch(); }} />}
        {all && <Similar ch={ch} categorySlug={ch.live?.category?.slug ?? ch.recentCategories[0]?.slug ?? null} />}
        {part === "videos" && videos.data?.length === 0 && <p className="home-none">{t("No past broadcasts.", "Geçmiş yayın yok.")}</p>}
      </div>
    </article>
  );
}
