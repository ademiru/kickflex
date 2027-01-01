import { useMemo, useState } from "react";
import { fetchFollowed } from "../state/live";
import type { FollowedChannel } from "../api/types";
import { SearchInput } from "../browse/FilterBar";
import { fmtInt, uptime } from "../lib/format";
import { prefs, usePref } from "../state/prefs";
import { Segmented } from "../ui/form";
import { t } from "../lib/i18n";
import { useAuthReady, useMe } from "../state/auth";
import { usePlayer } from "../state/player";
import { navigate } from "../state/router";
import { channelContext, LiveTile, watchLive, type LiveTileData } from "../ui/cards";
import { Avatar, EmptyState, ErrorState, IconButton, PageHeader, Section, SignInState, useNow } from "../ui/common";
import { Icon } from "../ui/Icon";
import { KeptNotice, Page, TileSkeletons, useFollowed } from "./shared";

/** One followed channel on air per line, for people who pick by name rather than picture. */
function LiveRow({ card, now, current }: { card: LiveTileData; now: number; current: boolean }) {
  return (
    <button type="button" className="live-row" data-warm={card.slug} data-current={current ? "" : undefined} onClick={() => watchLive(card.slug)} onContextMenu={channelContext(card)}>
      <Avatar src={card.avatar} name={card.name} size={36} />
      <span className="live-row-name">
        <strong>{card.name}</strong>
        <span>{card.category?.name ?? t("No category", "Kategori yok")}</span>
      </span>
      <span className="live-row-title" data-tip={card.title || undefined}>{card.title}</span>
      <span className="live-row-viewers tnum">{fmtInt(card.viewers)} {t(card.viewers === 1 ? "viewer" : "viewers", "izleyici")}</span>
      <span className="live-row-time tnum" data-tip={t("Time live", "Yayın süresi")}>{uptime(card.startedAt, now)}</span>
    </button>
  );
}

const OfflineCard = ({ f }: { f: FollowedChannel }) => (
  <button type="button" className="search-hit" onClick={() => navigate({ name: "channel", slug: f.slug })} onContextMenu={channelContext(f)}>
    <Avatar src={f.avatar} name={f.name} size={40} />
    <span className="search-hit-text">
      <span className="search-hit-name"><span>{f.name}</span></span>
    </span>
    <span className="search-go"><Icon name="forward" size={14} /></span>
  </button>
);

export function Following() {
  const me = useMe();
  const ready = useAuthReady();
  const followed = useFollowed();
  const now = useNow();
  const playing = usePlayer((s) => (s.source?.kind === "live" ? s.source.channel.slug : null));
  const view = usePref("followView");
  const [find, setFind] = useState("");
  const [scope, setScope] = useState<"all" | "live" | "offline">("all");
  const [syncing, setSyncing] = useState(false);
  const total = followed.data?.length ?? 0;
  const query = find.trim().toLowerCase();
  const { live, offline } = useMemo(() => {
    const live: LiveTileData[] = [];
    const offline: FollowedChannel[] = [];
    for (const f of followed.data ?? []) {
      if (query && !`${f.name} ${f.slug}`.toLowerCase().includes(query)) continue;
      if (f.live) live.push({ ...f, ...f.live });
      else offline.push(f);
    }
    return { live, offline };
  }, [followed.data, query]);
  const matches = live.length + offline.length;
  const refresh = () => {
    setSyncing(true);
    // The shared query surfaces failures and retains the last good list.
    void fetchFollowed().catch(() => {}).finally(() => setSyncing(false));
  };

  return (
    <Page>
      <PageHeader
        title={t("Following", "Takip edilenler")}
        meta={me && followed.data ? [
          `${fmtInt(total)} ${t(total === 1 ? "channel" : "channels", "kanal")}`,
          syncing ? t("Syncing with Kick…", "Kick ile eşitleniyor…") : t("Including offline channels", "Çevrimdışılar dahil"),
        ].filter(Boolean) : []}
        actions={<>
          {total > 0 && <SearchInput value={find} placeholder={t("Find a channel", "Kanal bul")} onChange={setFind} />}
          {scope !== "offline" && live.length > 0 && (
            <Segmented label={t("Layout", "Görünüm")} value={view} onChange={(followView) => prefs.set({ followView })}
              options={[["grid", t("Grid", "Izgara")], ["list", t("List", "Liste")]]} />
          )}
          {me && followed.data && <IconButton icon="refresh" tip={t("Sync follows with Kick", "Takipleri Kick ile eşitle")} disabled={syncing} onClick={refresh} />}
        </>}
      />
      {me && <KeptNotice query={followed} />}
      {me && total > 0 && (
        <div className="follow-status">
          <Segmented label={t("Channel status", "Kanal durumu")} value={scope} onChange={setScope}
            options={[["all", `${t("All", "Tümü")} ${fmtInt(matches)}`], ["live", `${t("Live", "Canlı")} ${fmtInt(live.length)}`],
              ["offline", `${t("Offline", "Çevrimdışı")} ${fmtInt(offline.length)}`]]} />
        </div>
      )}
      {!ready ? null : !me ? (
        <SignInState
          title={t("Channels you follow", "Takip ettiğin kanallar")}
          body={t("Sign in with your Kick account to see the channels you follow, with live channels first.", "Kick hesabınla giriş yap; takip ettiğin kanallar canlı olanlar önce burada listelensin.")}
        />
      ) : followed.error && !followed.data ? (
        <ErrorState error={followed.error} onRetry={followed.reload} />
      ) : followed.loading ? (
        <div className="grid grid-video"><TileSkeletons n={12} /></div>
      ) : total === 0 ? (
        <EmptyState
          icon="users"
          title={t("You don't follow anyone yet", "Henüz kimseyi takip etmiyorsun")}
          body={t("Click the heart on a channel page to follow it.", "Bir kanal sayfasında kalp düğmesiyle takip edebilirsin.")}
        />
      ) : matches === 0 ? (
        <EmptyState
          icon="search"
          title={t(`No channel matches "${find.trim()}"`, `"${find.trim()}" ile eşleşen kanal yok`)}
          body={t("This only looks through the channels you follow.", "Yalnızca takip ettiğin kanallarda aranır.")}
        />
      ) : (scope === "live" && !live.length) || (scope === "offline" && !offline.length) ? (
        <EmptyState icon="users" title={t("No channels in this filter", "Bu filtrede kanal yok")}
          body={t("Select All to see both live and offline channels.", "Canlı ve çevrimdışı kanalları birlikte görmek için Tümü’nü seç.")} />
      ) : (
        <>
          {scope !== "offline" && live.length > 0 && (
            <Section title={t("Live now", "Şu an canlı")}>
              {view === "grid" ? (
                <div className="grid grid-video">
                  {live.map((card) => <LiveTile key={card.slug} card={card} now={now} current={playing === card.slug} />)}
                </div>
              ) : (
                <div className="live-rows">
                  {live.map((card) => <LiveRow key={card.slug} card={card} now={now} current={playing === card.slug} />)}
                </div>
              )}
            </Section>
          )}
          {scope !== "live" && offline.length > 0 && (
            <Section title={t("Offline", "Çevrimdışı")}>
              <div className="off-grid">
                {offline.map((f) => <OfflineCard key={f.slug} f={f} />)}
              </div>
            </Section>
          )}
        </>
      )}
    </Page>
  );
}
