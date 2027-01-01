import { useState } from "react";
import { api } from "../api/commands";
import type { Channel, Clip, ClipSort, Page } from "../api/types";
import { useStanding } from "../chat/role";
import { t } from "../lib/i18n";
import { updateQueryData, useQuery } from "../lib/query";
import { clipsKey } from "../state/ownVideos";
import { usePlayer } from "../state/player";
import { toastError } from "../state/toasts";
import { ClipTile } from "../ui/cards";
import { Button, ErrorState } from "../ui/common";
import { Segmented } from "../ui/form";
import { openMenu } from "../ui/Menu";
import { clipMenu } from "../ui/OwnMore";
import { TileSkeletons } from "./shared";

/** A channel's clips, every one of them, read as far as you ask. */
export function useClipPages(slug: string, sort: ClipSort) {
  const key = clipsKey(slug, sort);
  const query = useQuery<Page<Clip>>(key, () => api.clipsPage(slug, sort), 5 * 60_000);
  const [busy, setBusy] = useState(false);
  const more = async () => {
    const cursor = query.data?.nextCursor;
    if (!cursor || busy) return;
    setBusy(true);
    try {
      const next = await api.clipsPage(slug, sort, cursor);
      updateQueryData<Page<Clip>>(key, (p) => {
        // Read again meanwhile: this page no longer follows it.
        if (p.nextCursor !== cursor) return p;
        const have = new Set(p.items.map((c) => c.id));
        return { items: [...p.items, ...next.items.filter((c) => !have.has(c.id))], nextCursor: next.nextCursor };
      });
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  return { ...query, busy, more: () => void more() };
}

const SORTS = [["date", t("Newest", "En yeni")], ["view", t("Most watched", "En çok izlenen")]] as const;

export function ClipGrid({ ch, onPlay }: { ch: Channel; onPlay: (c: Clip) => void }) {
  const [sort, setSort] = useState<ClipSort>("date");
  const clips = useClipPages(ch.slug, sort);
  const standing = useStanding(ch).data;
  const staff = !!standing && (standing.broadcaster || standing.moderator);
  const current = usePlayer((s) => (s.source?.kind === "clip" ? s.source.clip.id : null));
  return (
    <section className="clip-all">
      <Segmented label={t("Order", "Sıralama")} value={sort} options={SORTS} onChange={setSort} />
      {clips.error && !clips.data ? <ErrorState error={clips.error} onRetry={clips.reload} compact /> : (
        <div className="grid grid-video">
          {clips.data ? clips.data.items.map((c) => (
            <ClipTile key={c.id} clip={c} current={current === c.id} onPlay={() => onPlay(c)} onMore={staff ? (from) => openMenu(from, clipMenu(ch.slug, c), { align: "end" }) : undefined} />
          )) : <TileSkeletons n={8} />}
        </div>
      )}
      {clips.data && !clips.data.items.length && !clips.data.nextCursor && <p className="home-none">{t("No clips yet.", "Henüz klip yok.")}</p>}
      {clips.data?.nextCursor && <Button disabled={clips.busy} onClick={clips.more}>{clips.busy ? t("Loading…", "Yükleniyor…") : t("Show more", "Daha fazla göster")}</Button>}
    </section>
  );
}
