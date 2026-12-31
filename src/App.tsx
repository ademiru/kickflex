import { lazy, Suspense, useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import { ChatPanel, useChatTargetSync } from "./chat/ChatPanel";
import { EventStrip } from "./chat/EventStrip";
import { StreamerBar } from "./chat/StreamerBar";
import { useStore } from "./lib/store";
import { CategoryPage, Categories } from "./pages/Categories";
import { ChannelHome } from "./pages/ChannelHome";
import { ChannelPage } from "./pages/Channel";
import { Clips } from "./pages/Clips";
import { Following } from "./pages/Following";
import { Home } from "./pages/Home";
import { Recent } from "./pages/Recent";
import { Search } from "./pages/Search";
import { initAuth } from "./state/auth";
import { initPresence } from "./state/presence";
import { initXpSession } from "./state/xpSession";
import { initChatEvents } from "./state/chat";
import { initLiveWatch } from "./state/live";
import { initGrabs } from "./state/grabs";
import { initKickLinks } from "./state/kickLinks";
import { prefs, usePref } from "./state/prefs";
import { router, setScroller, useEntry, type Route } from "./state/router";
import { initTabClicks } from "./state/tabs";
import { TabStrip } from "./shell/TabStrip";
import { useHoliday } from "./holiday/holiday";
import { Snow } from "./holiday/Snow";
import { initDiscord } from "./state/discord";
import { initMemorySaver } from "./state/memorySaver";
import { PodcastCard } from "./shell/PodcastCard";
import { usePodcastDesk } from "./state/podcastDesk";
import { MiniPlayer } from "./shell/Overlays";
import { panels } from "./shell/panels";
import { themeShown } from "./state/themes";
import { channelEditor } from "./state/channelEditor";
import { whatsNew } from "./state/whatsNew";
import { player, stop } from "./state/player";
import { useNetworkWarnings } from "./shell/NetworkSettings";
import { ChestDrop } from "./shell/ChestDrop";
import { useShortcuts } from "./shell/shortcuts";
import { VideoSurface } from "./shell/VideoSurface";
import { useRailSlide } from "./shell/railSlide";
import { Sidebar } from "./shell/Sidebar";
import { TopBar } from "./shell/TopBar";
import { useChatShown, useCinema, useStreamer, useWide, useZoom } from "./state/view";
import { MenuHost } from "./ui/Menu";
import { ToastHost } from "./ui/Toasts";
import { TooltipHost } from "./ui/Tooltip";

// Opened now and then: they load when they are first needed.
const Rewards = lazy(() => import("./pages/Rewards").then((m) => ({ default: m.Rewards })));
const MultiPage = lazy(() => import("./multi/MultiPage").then((m) => ({ default: m.MultiPage })));
const Deck = lazy(() => import("./chat/Deck").then((m) => ({ default: m.Deck })));
const PanelsButton = lazy(() => import("./chat/Deck").then((m) => ({ default: m.PanelsButton })));
const PanelHost = lazy(() => import("./shell/SettingsPanel").then((m) => ({ default: m.PanelHost })));
const ChannelEditor = lazy(() => import("./shell/ChannelEditor"));
const WhatsNewHost = lazy(() => import("./shell/WhatsNew").then((m) => ({ default: m.WhatsNewHost })));

function PageFor({ route }: { route: Route }) {
  switch (route.name) {
    case "home":
      return <Home />;
    case "search":
      return <Search q={route.q} />;
    case "recent":
      return <Recent />;
    case "following":
      return <Following />;
    case "categories":
      return <Categories />;
    case "category":
      return <CategoryPage slug={route.slug} />;
    case "clips":
      return <Clips />;
    case "rewards":
      return <Rewards />;
    case "multi":
      return <MultiPage />;
    case "profile":
      return <ChannelHome key={route.slug} slug={route.slug} />;
    case "channel":
      return <ChannelPage slug={route.slug} />;
  }
}

function Island() {
  const entry = useEntry();
  const miniOnLeave = usePref("miniOnLeave");
  const podcast = usePref("podcast");
  useLayoutEffect(() => {
    const playing = player.get().source;
    if (playing && !miniOnLeave && !podcast && !("slug" in entry.route && entry.route.name !== "category" && entry.route.slug === playing.channel.slug)) {
      stop();
    }
  }, [entry.route, miniOnLeave, podcast]);
  const scroller = useRef<HTMLDivElement>(null);
  const cinema = useCinema();
  // Pages with a stream on them stay clear of it.
  const snow = useHoliday() && entry.route.name !== "channel" && entry.route.name !== "multi";

  useLayoutEffect(() => {
    setScroller(scroller.current);
    return () => setScroller(null);
  }, []);

  // Restore the remembered scroll position when returning to a history entry.
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = entry.scroll;
  }, [entry.key, entry.scroll]);

  return (
    <main className="island">
      {snow && <Snow />}
      <div ref={scroller} className="island-scroll" data-hidden={cinema ? "" : undefined}>
        <div key={entry.key} className="page-fade">
          <Suspense><PageFor route={entry.route} /></Suspense>
        </div>
      </div>
      {cinema && <VideoSurface slot="cinema" className="cinema" />}
    </main>
  );
}

export default function App() {
  const sidebarOpen = useStore(prefs, (s) => s.sidebarOpen);
  const sidebarWidth = useStore(prefs, (s) => s.sidebarWidth);
  const cinema = useCinema();
  const wide = useWide();
  const streamer = useStreamer();
  const railCompact = usePref("sidebarCompact");
  const rail = useRailSlide(sidebarOpen, railCompact, wide || streamer);
  const tabs = useStore(router, (s) => s.tabs.length > 1) && !wide && !streamer;
  const showChat = useChatShown();
  const overlay = usePref("theaterChat") === "overlay" && cinema && !streamer;
  const side = usePref("chatSide");
  const fit = usePref("fit");
  const stage = usePref("stageSize");
  const theme = usePref("theme");
  const podcast = usePref("podcast");
  const desk = usePodcastDesk();
  const panel = useStore(panels, (s) => !!s.open);
  const news = useStore(whatsNew, (s) => !!s.open.length);
  const editing = useStore(channelEditor, (s) => !!s.open);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = themeShown(theme);
  }, [theme]);
  // On the root, since panels outside the app measure from the bar too.
  const bar = usePref("topbar");
  useLayoutEffect(() => {
    document.documentElement.dataset.topbar = bar;
  }, [bar]);

  useEffect(() => {
    const offs = [initAuth(), initChatEvents(), initLiveWatch(), initGrabs(), initPresence(), initXpSession(), initTabClicks(), initKickLinks(), initMemorySaver(), initDiscord()];
    return () => offs.forEach((off) => off());
  }, []);

  useChatTargetSync();
  useNetworkWarnings();
  useShortcuts(streamer);
  useZoom(desk);

  if (desk) return <PodcastCard desk />;

  return (
    <div
      className="app"
      style={{ "--sidebar": `${sidebarWidth}px` } as CSSProperties}
      data-cinema={wide && !streamer ? "" : undefined}
      data-streamer={streamer ? "" : undefined}
      data-tabs={tabs ? "" : undefined}
      data-chat-side={streamer ? "right" : side}
      data-fit={fit}
      data-stage={stage}
    >
      {streamer ? <StreamerBar><Suspense><PanelsButton /></Suspense></StreamerBar> : !wide && <TopBar />}
      {streamer && <EventStrip />}
      {tabs && <TabStrip />}
      <div className="body">
        {rail && !wide && !streamer && <Sidebar leaving={!sidebarOpen} />}
        {streamer ? <Suspense><Deck /></Suspense> : <Island />}
        {!streamer && showChat && <ChatPanel overlay={overlay} streamer={false} />}
      </div>
      {!cinema && !streamer && (podcast ? <PodcastCard /> : <MiniPlayer />)}
      {panel && <Suspense><PanelHost /></Suspense>}
      <MenuHost />
      <TooltipHost />
      <ToastHost />
      <ChestDrop />
      {editing && <Suspense><ChannelEditor /></Suspense>}
      {news && <Suspense><WhatsNewHost /></Suspense>}
    </div>
  );
}
