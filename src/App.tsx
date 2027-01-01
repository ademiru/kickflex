import { lazy, Suspense, useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import { api } from "./api/commands";
import { ChatPanel, useChatTargetSync } from "./chat/ChatPanel";
import { EventStrip } from "./chat/EventStrip";
import { StreamerBar } from "./chat/StreamerBar";
import { useStore } from "./lib/store";
import { Home } from "./pages/Home";
import { initAuth, useMe } from "./state/auth";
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
import { initDiscord } from "./state/discord";
import { initMemorySaver } from "./state/memorySaver";
import { initWarm } from "./state/warm";
import { PodcastBar, PodcastCard } from "./shell/PodcastCard";
import { usePodcastDesk } from "./state/podcastDesk";
import { MiniPlayer } from "./shell/Overlays";
import { panels } from "./shell/panels";
import { channelEditor } from "./state/channelEditor";
import { whatsNew } from "./state/whatsNew";
import { player, stop } from "./state/player";
import { useNetworkWarnings } from "./shell/NetworkSettings";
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
const Categories = lazy(() => import("./pages/Categories").then((m) => ({ default: m.Categories })));
const CategoryPage = lazy(() => import("./pages/Categories").then((m) => ({ default: m.CategoryPage })));
const ChannelHome = lazy(() => import("./pages/ChannelHome").then((m) => ({ default: m.ChannelHome })));
const ChannelPage = lazy(() => import("./pages/Channel").then((m) => ({ default: m.ChannelPage })));
const Clips = lazy(() => import("./pages/Clips").then((m) => ({ default: m.Clips })));
const Following = lazy(() => import("./pages/Following").then((m) => ({ default: m.Following })));
const Recent = lazy(() => import("./pages/Recent").then((m) => ({ default: m.Recent })));
const Search = lazy(() => import("./pages/Search").then((m) => ({ default: m.Search })));
const ChestDrop = lazy(() => import("./shell/ChestDrop").then((m) => ({ default: m.ChestDrop })));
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
      return <ChannelHome key={`${route.slug}:${route.part}`} slug={route.slug} open={route.part} />;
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
  const me = useMe();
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
  const place = usePref("podcastPlace");
  const desk = usePodcastDesk();
  const panel = useStore(panels, (s) => !!s.open);
  const news = useStore(whatsNew, (s) => !!s.open.length);
  const editing = useStore(channelEditor, (s) => !!s.open);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    void api.windowClear(theme === "glass").catch(() => {});
  }, [theme]);
  // On the root, since panels outside the app measure from the bar too.
  const bar = usePref("topbar");
  useLayoutEffect(() => {
    document.documentElement.dataset.topbar = bar;
  }, [bar]);

  useEffect(() => {
    const offs = [initAuth(), initChatEvents(), initLiveWatch(), initGrabs(), initPresence(), initXpSession(), initTabClicks(), initKickLinks(), initMemorySaver(), initDiscord(), initWarm()];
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
      {!cinema && !streamer && (!podcast ? <MiniPlayer /> : place === "bar" ? <PodcastBar /> : <PodcastCard />)}
      {panel && <Suspense><PanelHost /></Suspense>}
      <MenuHost />
      <TooltipHost />
      <ToastHost />
      {me && <Suspense><ChestDrop /></Suspense>}
      {editing && <Suspense><ChannelEditor /></Suspense>}
      {news && <Suspense><WhatsNewHost /></Suspense>}
    </div>
  );
}
