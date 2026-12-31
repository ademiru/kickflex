import { api } from "../api/commands";
import type { Channel } from "../api/types";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { openMulti } from "../multi/state";
import { usePlayer } from "../state/player";
import { orderTabs, router, selectTab, tabRoute, type Route, type Tab } from "../state/router";
import { openInTab, shutTab } from "../state/tabs";
import { Avatar, IconButton } from "../ui/common";
import { Icon } from "../ui/Icon";
import { useArrange } from "../ui/useArrange";
import { pageOf } from "./pages";

function ChannelLabel({ slug }: { slug: string }) {
  // Loaded ahead, so the tab has its name and opens at once.
  const { data } = useQuery<Channel>(`channel:${slug}`, () => api.channelGet(slug), 5 * 60_000);
  const playing = usePlayer((s) => s.source?.channel.slug === slug && s.intent);
  return (
    <>
      <Avatar src={data?.avatar ?? null} name={data?.name ?? slug} size={22} live={!!data?.live} />
      <span className="tab-name">{data?.name ?? slug}</span>
      {playing && <Icon name="volume" size={13} />}
    </>
  );
}

function PageLabel({ route }: { route: Exclude<Route, { name: "channel" }> }) {
  const [icon, name] = pageOf(route);
  return (
    <>
      <Icon name={icon} size={16} />
      <span className="tab-name">{name}</span>
    </>
  );
}

function TabItem({ tab, active, arrange }: { tab: Tab; active: boolean; arrange: ReturnType<typeof useArrange> }) {
  const route = tabRoute(tab);
  const id = String(tab.id);
  const { onPointerDown, ...handle } = arrange.handle(id);
  const close = t("Close tab", "Sekmeyi kapat");
  return (
    <div
      className="tab"
      data-active={active ? "" : undefined}
      {...arrange.piece(id)}
      onPointerDown={(e) => { if (!(e.target as Element).closest(".tab-x")) onPointerDown(e); }}
      onDragStart={handle.onDragStart}
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      onAuxClick={(e) => e.button === 1 && shutTab(tab.id)}
    >
      <button type="button" role="tab" aria-selected={active} className="tab-main" aria-keyshortcuts={handle["aria-keyshortcuts"]}
        onKeyDown={handle.onKeyDown} onClick={() => selectTab(tab.id)}>
        {route.name === "channel" ? <ChannelLabel slug={route.slug} /> : <PageLabel route={route} />}
      </button>
      <button type="button" className="tab-x" aria-label={close} data-tip={close} data-tip-key={active ? "Ctrl W" : undefined} data-tip-side="bottom" onClick={() => shutTab(tab.id)}>
        <Icon name="x" size={11} />
      </button>
    </div>
  );
}

/** Open tabs, shown once there are two. */
export function TabStrip() {
  const tabs = useStore(router, (s) => s.tabs);
  const active = useStore(router, (s) => s.active);
  const arrange = useArrange(tabs.map((tab) => String(tab.id)), (ids) => orderTabs(ids.map(Number)), { axis: "x" });
  const channels = [...new Set(tabs.map(tabRoute).flatMap((r) => (r.name === "channel" ? [r.slug] : [])))];

  return (
    <div className="tabs">
      <div ref={arrange.box} className="tabs-list" role="tablist" aria-label={t("Tabs", "Sekmeler")}>
        {arrange.shown.map((id) => {
          const tab = tabs.find((x) => String(x.id) === id);
          return tab && <TabItem key={id} tab={tab} active={tab.id === active} arrange={arrange} />;
        })}
      </div>
      <IconButton variant="glyph" icon="plus" tip={t("New tab", "Yeni sekme")} tipKey="Ctrl T" tipSide="bottom" onClick={() => openInTab({ name: "home" })} />
      {channels.length > 1 && (
        <button type="button" className="tabs-together" data-tip={t("Open these channels in multi-view", "Bu kanalları çoklu izlemede aç")} data-tip-side="bottom" onClick={() => openMulti(channels)}>
          <Icon name="multi" size={15} />
          {t("Watch together", "Birlikte izle")}
        </button>
      )}
    </div>
  );
}
