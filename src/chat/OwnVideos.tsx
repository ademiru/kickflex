import { useState } from "react";
import { api } from "../api/commands";
import type { Channel, Clip, Vod } from "../api/types";
import { fmtAgo, fmtClock, fmtCompact, fmtDate } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useClipPages } from "../pages/ClipGrid";
import { useChannel } from "../pages/Channel";
import { playClip, playVod } from "../state/player";
import { exitStreamer } from "../state/view";
import { Button, ErrorState, Img, Skel } from "../ui/common";
import { Segmented } from "../ui/form";
import { Icon } from "../ui/Icon";
import { openMenu, type MenuItem } from "../ui/Menu";
import { ACCESS, clipMenu, useVodMenu } from "../ui/OwnMore";

const views = (n: number) => t(`${fmtCompact(n)} ${n === 1 ? "view" : "views"}`, `${fmtCompact(n)} izlenme`);

/** One press anywhere on it opens what can be done with it. */
function Row({ picture, length, title, about, mark, items }: { picture: string | null; length: number; title: string; about: string[]; mark?: string | null; items: (from: HTMLElement) => MenuItem[] }) {
  return (
    <button type="button" className="raid-to own-row" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, items(e.currentTarget), { align: "end" })}>
      <span className="raid-pic"><Img src={picture} fallback={<Icon name="film" size={18} />} />{length > 0 && <time className="tnum">{fmtClock(length)}</time>}</span>
      <span className="crew-who"><b dir="auto">{title}</b><small className="tnum own-about">{about.map((x) => <span key={x}>{x}</span>)}</small>{mark && <small className="own-mark">{mark}</small>}</span>
      <Icon name="more" size={16} />
    </button>
  );
}

function VodRow({ ch, vod }: { ch: Channel; vod: Vod }) {
  const menu = useVodMenu(ch, vod, () => { exitStreamer(); void playVod(ch, vod); });
  const mark = [vod.access && vod.access !== "public" && ACCESS[vod.access], vod.pinned && t("Pinned", "Sabit")].filter(Boolean).join(" · ");
  return (
    <li>
      <Row picture={vod.thumbnail} length={vod.durationMs / 1000} title={vod.title || t("Untitled broadcast", "Adsız yayın")} about={[fmtDate(vod.startedAt), views(vod.views)]} mark={mark} items={menu.items} />
      {menu.box}
    </li>
  );
}

const Waiting = () => <><Skel h={63} r={10} /><Skel h={63} r={10} /><Skel h={63} r={10} /></>;

function Vods({ ch }: { ch: Channel }) {
  const query = useQuery<Vod[]>(`videos:${ch.slug}`, () => api.channelVideos(ch.slug), 30_000);
  if (!query.data) return query.error ? <ErrorState compact error={query.error} onRetry={query.reload} /> : <Waiting />;
  if (!query.data.length) return <p className="ctl-note">{t("Your broadcasts are listed here when they end.", "Yayınların bitince burada listelenir.")}</p>;
  return <ul className="crew-list">{query.data.map((v) => <VodRow key={v.id} ch={ch} vod={v} />)}</ul>;
}

function Clips({ ch }: { ch: Channel }) {
  const clips = useClipPages(ch.slug, "date");
  const watch = (c: Clip) => { exitStreamer(); void playClip(ch, c); };
  if (!clips.data) return clips.error ? <ErrorState compact error={clips.error} onRetry={clips.reload} /> : <Waiting />;
  return (
    <>
      {clips.data.items.length > 0 && <ul className="crew-list">{clips.data.items.map((c) => (
        <li key={c.id}><Row picture={c.thumbnail} length={c.durationS} title={c.title} about={[fmtAgo(c.createdAt), views(c.views)]} mark={`@${c.creator}`} items={() => clipMenu(ch.slug, c, () => watch(c))} /></li>
      ))}</ul>}
      {!clips.data.items.length && !clips.data.nextCursor && <p className="ctl-note">{t("No clips yet.", "Henüz klip yok.")}</p>}
      {clips.data.nextCursor && <Button disabled={clips.busy} onClick={clips.more}>{clips.busy ? t("Loading…", "Yükleniyor…") : t("Older clips", "Daha eski klipler")}</Button>}
    </>
  );
}

/** The channel's past, in one place: what was broadcast and what was clipped from it. */
export function OwnVideos({ slug, owner }: { slug: string; owner: boolean }) {
  const ch = useChannel(slug).data;
  const [part, setPart] = useState<"vods" | "clips">(owner ? "vods" : "clips");
  if (!ch) return <Waiting />;
  return (
    <>
      {owner && <Segmented label={t("Show", "Göster")} value={part} options={[["vods", t("Broadcasts", "Yayınlar")], ["clips", t("Clips", "Klipler")]] as const} onChange={setPart} />}
      {part === "vods" ? <Vods ch={ch} /> : <Clips ch={ch} />}
    </>
  );
}
