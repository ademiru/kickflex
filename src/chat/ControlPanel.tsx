import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/commands";
import type { Appeal, Channel, ChatModes, StreamHealth } from "../api/types";
import { fmtInt } from "../lib/format";
import { t } from "../lib/i18n";
import { useQuery } from "../lib/query";
import { createStore, useStore } from "../lib/store";
import { useMe } from "../state/auth";
import { useChat, type Room } from "../state/chat";
import { openPanel } from "../state/deck";
import { lower, raise, type Step } from "../state/shield";
import { Img, SignInState } from "../ui/common";
import { Switch } from "../ui/form";
import { Icon, type IconName } from "../ui/Icon";
import { openMenu } from "../ui/Menu";
import { AskChat, SureButton } from "./AskChat";
import { CrewTool, TOOLS, type ToolId } from "./CrewTools";
import { NextSong } from "./LinkQueue";
import { FOLLOW, followLabel, SLOW, useModeChange, withCurrent } from "./ModeControls";
import { runCommand } from "./modActions";
import { QuickMod } from "./QuickMod";
import { WaitingRewards } from "./Redemptions";
import { useCanModerate, useChatStanding } from "./role";
import { StreamInfoPanel } from "./StreamInfoPanel";
import "./control.css";

/** What the shield put in place, by channel, so taking it down restores the chat as it was. */
const shields = createStore<{ down: Readonly<Record<number, readonly Step[]>> }>({ down: {} });

const WRONG: Record<string, string> = { resolution: t("resolution", "çözünürlük"), bitrate: t("bitrate", "bit hızı"), framerate: t("frame rate", "kare hızı"), keyframe_interval: t("keyframe interval", "anahtar kare aralığı") };
function healthText(h: StreamHealth): string {
  if (h.state === "starving") return t("Kick isn't getting enough of your stream. Check the connection.", "Yayın Kick'e eksik ulaşıyor. Bağlantıyı kontrol et.");
  if (h.state === "error") return t("Kick reports a problem with the stream.", "Kick yayında sorun bildiriyor.");
  if (h.state === "misconfigured") return h.wrong.length ? t(`Check in your encoder: ${h.wrong.map((w) => WRONG[w]).join(", ")}`, `Yayın programında kontrol et: ${h.wrong.map((w) => WRONG[w]).join(", ")}`) : t("Some encoder settings are off.", "Yayın programının bazı ayarları uygun değil.");
  return t("Stream is healthy", "Yayın sağlıklı");
}

/** How Kick receives the stream. Says nothing where Kick doesn't tell. */
function Health({ channelId }: { channelId: number }) {
  const { data: h, reload } = useQuery<StreamHealth | null>(`health:${channelId}`, () => api.streamHealth(channelId), 20_000);
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) reload(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [reload]);
  if (!h || h.state === "offline") return null;
  return (
    <p className="ctl-health" data-state={h.state} role="status">
      <Icon name={h.state === "healthy" ? "check" : "alert"} size={14} /><span>{healthText(h)}</span>
      <small className="tnum">{[h.kbps && `${fmtInt(h.kbps)} kbps`, h.resolution?.replace(/^\d+x(\d+)$/, "$1p"), h.fps && `${h.fps} fps`].filter(Boolean).join(" · ")}</small>
    </p>
  );
}

function Broadcast({ slug, owner }: { slug: string; owner: boolean }) {
  const { data: ch } = useQuery<Channel>(`channel:${slug}`, () => api.channelGet(slug), 60_000);
  const { data: info } = useQuery(`streamInfo:${slug}`, () => api.streamInfo(slug), 60_000);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  const category = info?.category ?? ch?.live?.category;
  return (
    <section className="ctl-top">
      <button type="button" className="ctl-stream" aria-haspopup="dialog" aria-expanded={!!anchor} onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}>
        <span className="ctl-cover"><Img src={ch?.live?.thumbnail ?? category?.thumbnail ?? null} /><Icon name="pencil" size={14} /></span>
        <span className="ctl-what"><b dir="auto">{info?.title ?? ch?.live?.title ?? "…"}</b><small>{category?.name ?? t("No category", "Kategori yok")}</small></span>
      </button>
      {ch && anchor && <StreamInfoPanel ch={ch} owner={owner} anchor={anchor} onClose={close} />}
      {ch?.live && <Health channelId={ch.id} />}
    </section>
  );
}

type RuleProps = { icon: IconName; name: string; on: boolean; state?: string; busy?: boolean; onPress: () => void; values?: { label: string; checked: boolean; onSelect: () => void }[]; tip?: string };

/** One switch to a line. What stands before it picks how strict the rule is. */
function Rule({ icon, name, on, state, busy, onPress, values, tip }: RuleProps) {
  return (
    <div className="ctl-rule" data-on={on ? "" : undefined} data-tip={tip}>
      <Icon name={icon} size={20} /><span>{name}</span>
      {on && values && <button type="button" className="ctl-value tnum" aria-haspopup="menu" disabled={busy} aria-label={t(`${name}: how strict`, `${name}: ayarı`)} onClick={(e) => openMenu(e.currentTarget, values)}>{state}<Icon name="chevronDown" size={12} /></button>}
      <Switch on={on} label={name} onChange={() => { if (!busy) onPress(); }} />
    </div>
  );
}

function ChatRules({ channelId, slug, modes }: { channelId: number; slug: string; modes: ChatModes }) {
  const { busy, change, run } = useModeChange(channelId);
  const down = useStore(shields, (s) => s.down[channelId]);
  const setShield = async () => {
    if (!down) {
      const plan = raise(modes);
      if (await run(plan.up)) shields.set((s) => ({ down: { ...s.down, [channelId]: plan.down } }));
      return;
    }
    if (await run(lower(down, modes))) shields.set((s) => {
      const { [channelId]: _, ...rest } = s.down;
      return { down: rest };
    });
  };
  const slowText = (s: number) => t(`${s} s`, `${s} sn`);
  return (
    <section className="ctl-rules" aria-label={t("Chat", "Sohbet")} aria-busy={busy}>
        <Rule icon="slow" name={t("Slow mode", "Yavaş mod")} on={modes.slow !== null} state={slowText(modes.slow ?? 0)} busy={busy}
          onPress={() => void change("slow", modes.slow === null, modes.slow === null ? 5 : null)}
          values={withCurrent(SLOW, modes.slow).map((s) => ({ label: slowText(s), checked: modes.slow === s, onSelect: () => void change("slow", true, s) }))} />
        <Rule icon="followers" name={t("Followers only", "Yalnız takipçi")} on={modes.followersOnly !== null} state={modes.followersOnly ? followLabel(modes.followersOnly) : t("On", "Açık")} busy={busy}
          onPress={() => void change("followers", modes.followersOnly === null, modes.followersOnly === null ? 0 : null)}
          values={withCurrent(FOLLOW, modes.followersOnly).map((m) => ({ label: m ? t(`Followed for ${followLabel(m)}`, `${followLabel(m)} takip etmiş`) : t("Any follower", "Her takipçi"), checked: modes.followersOnly === m, onSelect: () => void change("followers", true, m) }))} />
        <Rule icon="star" name={t("Subs only", "Yalnız abone")} on={modes.subscribersOnly} busy={busy} onPress={() => void change("subscribers", !modes.subscribersOnly)} />
        <Rule icon="emote" name={t("Emotes only", "Yalnız emote")} on={modes.emotesOnly} busy={busy} onPress={() => void change("emotes", !modes.emotesOnly)} />
        <Rule icon="shield" name={t("Shield", "Kalkan")} on={!!down} busy={busy} onPress={() => void setShield()}
          tip={t("Against bots and raids: 10 s slow mode and only those who followed at least 10 minutes ago. Off, the chat is as it was.", "Bot ve saldırıya karşı: 10 sn yavaş mod ve en az 10 dakikadır takip edenler. Kapatınca sohbet eski haline döner.")} />
        <div className="ctl-rule"><Icon name="trash" size={20} /><span>{t("Clear chat", "Sohbeti temizle")}</span>
          <SureButton name={t("Clear", "Temizle")} sure={t("For everyone?", "Herkeste silinsin mi?")} onSure={() => void runCommand({ do: "clear" }, { channelId, slug })} /></div>
    </section>
  );
}

/** Only what waits for an answer. The full lists are one press away. */
function Waiting({ room, slug, staff }: { room: Room; slug: string; staff: boolean }) {
  const entries = useStore(room.links, (s) => s.entries);
  const songs = useMemo(() => entries.filter((e) => e.song && !e.opened).length, [entries]);
  return (
    <section>
      <h3>{t("Waiting for you", "Seni bekleyenler")}</h3>
      {staff && <WaitingRewards slug={slug} onAll={() => openPanel("rewards")} />}
      <NextSong room={room} slug={slug} />
      <button type="button" className="ctl-all" onClick={() => openPanel("songs")}>
        <Icon name="music" size={16} /><span>{songs ? t(`${fmtInt(songs)} ${songs === 1 ? "song" : "songs"} in the queue`, `Sırada ${fmtInt(songs)} şarkı`) : t("No songs in the queue", "Sırada şarkı yok")}</span><Icon name="chevronRight" size={13} />
      </button>
    </section>
  );
}

const PAGES: { id: ToolId | null; name: string; icon: IconName; owner?: boolean }[] = [{ id: null, name: t("Stream", "Yayın"), icon: "sliders" }, ...TOOLS];

/** Every page is one press away and none hides another: the strip never leaves. */
function Rail({ channelId, owner, tool, onOpen }: { channelId: number; owner: boolean; tool: ToolId | null; onOpen: (id: ToolId | null) => void }) {
  const { data: appeals } = useQuery<Appeal[]>(`appeals:${channelId}`, () => api.appeals(channelId), 60_000);
  const waiting = appeals?.length ?? 0;
  return (
    <nav className="ctl-rail" aria-label={t("Controls", "Kumanda")} onKeyDown={(e) => {
      const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      if (!by) return;
      e.preventDefault();
      const all = [...e.currentTarget.querySelectorAll("button")];
      all[(all.indexOf(e.target as HTMLButtonElement) + by + all.length) % all.length]?.focus();
    }}>
      {PAGES.filter((x) => owner || !x.owner).map((x) => {
        const n = x.id === "bans" ? waiting : 0;
        return (
          <button key={x.name} type="button" aria-current={x.id === tool ? "page" : undefined} data-tip={x.name} aria-label={n ? t(`${x.name}, ${n} asking to come back`, `${x.name}, ${n} kişi geri dönmek istiyor`) : x.name} onClick={() => onOpen(x.id)}>
            <Icon name={x.icon} size={21} />{n > 0 && <em className="tnum" aria-hidden="true">{n > 9 ? "9+" : n}</em>}
          </button>
        );
      })}
    </nav>
  );
}

/** Everything a broadcaster or a moderator does during a stream, in one panel. */
export function ControlPanel({ room, slug }: { room: Room; slug: string }) {
  const me = useMe();
  const standing = useChatStanding();
  const staff = useCanModerate();
  const channelId = useChat((s) => s.target?.channelId);
  const modes = useChat((s) => s.modes);
  const [wanted, setTool] = useState<ToolId | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => setTool(null), [slug]);
  const owner = !!standing?.broadcaster;
  const tool = staff && channelId && (owner || !TOOLS.find((x) => x.id === wanted)?.owner) ? wanted : null;
  useEffect(() => {
    if (!tool) return;
    // From a tool, Escape goes to the stream's page before it leaves streamer mode.
    const back = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || !root.current?.contains(e.target as Node)) return;
      e.preventDefault();
      setTool(null);
      root.current.querySelector<HTMLElement>(".ctl-rail > button")?.focus();
    };
    document.addEventListener("keydown", back);
    return () => document.removeEventListener("keydown", back);
  }, [tool]);
  if (!me) return <SignInState title={t("Sign in to run the stream", "Yayını yönetmek için giriş yap")} body={t("The controls open for the channel's owner and moderators.", "Kumanda, kanal sahibine ve moderatörlere açılır.")} />;
  return (
    <div className="ctl" ref={root}>
      {staff && channelId && <Rail channelId={channelId} owner={owner} tool={tool} onOpen={setTool} />}
      {tool && channelId && <CrewTool key={`${tool}:${slug}`} id={tool} slug={slug} channelId={channelId} owner={owner} />}
      {/* Stays while a tool is open, so a question half written is still there. */}
      <div className="ctl-page" hidden={!!tool}><div className="ctl-scroll ctl-home">
        {staff && <Broadcast slug={slug} owner={owner} />}
        {staff && <AskChat key={slug} slug={slug} room={room} />}
        {staff && channelId && modes && <ChatRules key={channelId} channelId={channelId} slug={slug} modes={modes} />}
        {standing && !staff && <p className="ctl-note">{t("You aren't on this channel's team, so only the song queue is here.", "Bu kanalın ekibinde değilsin; burada yalnızca şarkı sırası var.")}</p>}
        <Waiting room={room} slug={slug} staff={staff} />
        {staff && <QuickMod slug={slug} />}
      </div></div>
    </div>
  );
}
