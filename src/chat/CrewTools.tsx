import { useEffect, useState, type ReactNode } from "react";
import { api } from "../api/commands";
import type { Appeal, BanRow, Category, Channel, ChannelGoal, FollowedChannel, LiveCard, ManagedReward, Page, StreamInfo, TeamRole } from "../api/types";
import { inkOn } from "../lib/color";
import { fmtAgo, fmtInt } from "../lib/format";
import { locale, t } from "../lib/i18n";
import { invalidate, updateQueryData, useQuery, type Query } from "../lib/query";
import { openUser } from "../shell/panels";
import { handleSessionError, useMe } from "../state/auth";
import { usePref } from "../state/prefs";
import { toast } from "../state/toasts";
import { Avatar, Button, ErrorState, Img, Skel } from "../ui/common";
import { Segmented, Switch } from "../ui/form";
import { Icon, type IconName } from "../ui/Icon";
import { SureButton } from "./AskChat";
import { punish } from "./modActions";
import { OwnVideos } from "./OwnVideos";

export type ToolId = "rewards" | "bans" | "words" | "goals" | "team" | "raid" | "videos";
type ToolProps = { slug: string; channelId: number };

/** `owner`: Kick keeps it to the channel's owner. */
export const TOOLS: { id: ToolId; name: string; icon: IconName; owner?: boolean }[] = [
  { id: "rewards", name: t("Rewards", "Ödüller"), icon: "gift" },
  { id: "bans", name: t("Bans", "Yasaklılar"), icon: "ban" },
  { id: "goals", name: t("Kick goals", "Kick hedefleri"), icon: "target" },
  { id: "videos", name: t("Videos", "Videolar"), icon: "film" },
  { id: "raid", name: t("Raid", "Raid"), icon: "raid", owner: true },
  { id: "team", name: t("Team", "Ekip"), icon: "users", owner: true },
  { id: "words", name: t("Blocked words", "Yasak kelimeler"), icon: "words" },
];

/** A page of the panel: its name, what it holds, and what stays at its foot. */
export function Sheet({ title, foot, children }: { title: string; foot?: ReactNode; children: ReactNode }) {
  return (
    <section className="ctl-page" aria-label={title}>
      <div className="ctl-scroll crew"><h3 className="crew-title">{title}</h3>{children}</div>
      {foot}
    </section>
  );
}

function Find({ value, label, onChange }: { value: string; label: string; onChange: (text: string) => void }) {
  return (
    <label className="crew-find"><Icon name="search" size={16} />
      <input type="search" value={value} placeholder={label} aria-label={label} spellCheck={false} autoComplete="off" onChange={(e) => onChange(e.target.value)} /></label>
  );
}

function Person({ name, slug, about }: { name: string; slug: string; about?: string }) {
  return (
    <>
      <Avatar src={null} name={name} size={40} className="crew-face" />
      <div className="crew-who"><button type="button" onClick={(e) => openUser(e.currentTarget, name, slug)}>{name}</button>{about && <small dir="auto">{about}</small>}</div>
    </>
  );
}

/** Runs one change at a time and reads the list again either way: the answer may have been lost. */
function useChange(key: string) {
  const [busy, setBusy] = useState<string | null>(null);
  const change = async (id: string, act: () => Promise<unknown>, failed: string) => {
    if (busy !== null) return false;
    setBusy(id);
    try {
      await act();
      return true;
    } catch (e) {
      handleSessionError(e, failed);
      return false;
    } finally {
      setBusy(null);
      invalidate(key);
    }
  };
  return { busy, change };
}

function Loaded<T>({ query, empty, children }: { query: Query<T[]>; empty: string; children: (list: T[]) => ReactNode }) {
  if (query.data) return query.data.length ? children(query.data) : <p className="ctl-note">{empty}</p>;
  if (!query.error) return <><Skel h={44} r={10} /><Skel h={44} r={10} /><Skel h={44} r={10} /></>;
  if (query.error.kind === "unauthorized" || query.error.kind === "blocked") return <p className="ctl-note">{t("Kick doesn't open this to your role in the channel.", "Kick bunu kanaldaki rolüne açmıyor.")}</p>;
  return <ErrorState compact error={query.error} onRetry={query.reload} />;
}

function AddLine({ label, placeholder, busy, onAdd }: { label: string; placeholder: string; busy: boolean; onAdd: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  return (
    <form className="crew-add" onSubmit={(e) => {
      e.preventDefault();
      if (text.trim()) void onAdd(text.trim()).then((ok) => ok && setText(""));
    }}>
      <input value={text} aria-label={label} placeholder={placeholder} spellCheck={false} autoComplete="off" maxLength={100} onChange={(e) => setText(e.target.value)} />
      <Button type="submit" disabled={busy || !text.trim()}>{t("Add", "Ekle")}</Button>
    </form>
  );
}

const nameOf = (text: string) => text.replace(/^@/, "").trim();

function Rewards({ slug }: ToolProps) {
  const key = `managedRewards:${slug}`;
  const query = useQuery<ManagedReward[]>(key, () => api.managedRewards(slug), 15_000);
  const { busy, change } = useChange(key);
  return (
    <Loaded query={query} empty={t("This channel has no rewards yet.", "Bu kanalda henüz ödül yok.")}>{(list) => (
      <ul className="crew-list crew-wide">{list.map((r) => (
        <li key={r.id} data-off={!r.enabled || r.paused ? "" : undefined}>
          <span className="crew-cost tnum" style={r.enabled && !r.paused && inkOn(r.color) ? { background: r.color!, color: inkOn(r.color) } : undefined} aria-label={t(`${fmtInt(r.cost)} points`, `${fmtInt(r.cost)} puan`)}>{fmtInt(r.cost)}</span>
          <div className="crew-who"><b dir="auto">{r.title}</b>{(!r.enabled || r.paused) && <small>{r.enabled ? t("Paused", "Duraklatıldı") : t("Switched off on Kick", "Kick'te kapalı")}</small>}</div>
          {r.enabled && <Switch on={!r.paused} label={t(`Accept ${r.title}`, `${r.title} alınsın`)} onChange={(on) => {
            if (busy !== null) return;
            updateQueryData<ManagedReward[]>(key, (all) => all.map((x) => (x.id === r.id ? { ...x, paused: !on } : x)));
            void change(r.id, () => api.pauseReward(slug, r.id, !on), t("Couldn't change the reward", "Ödül değiştirilemedi"));
          }} />}
        </li>
      ))}</ul>
    )}</Loaded>
  );
}

function Bans({ slug, channelId }: ToolProps) {
  const key = `bans:${slug}`;
  const query = useQuery<BanRow[]>(key, () => api.bans(slug), 15_000);
  const appeals = useQuery<Appeal[]>(`appeals:${channelId}`, () => api.appeals(channelId), 30_000);
  const settled = useChange(`appeals:${channelId}`);
  const { busy, change } = useChange(key);
  const [find, setFind] = useState("");
  const settle = (a: Appeal, approve: boolean) => void settled.change(a.id, () => api.settleAppeal(channelId, a.id, approve), t("Couldn't answer the request", "Talep yanıtlanamadı"))
    .then((ok) => ok && approve && invalidate(key));
  return (
    <>
      {!!appeals.data?.length && (
        <>
          <h4>{t("Asking to come back", "Geri dönmek isteyenler")}</h4>
          {appeals.data.map((a) => (
            <article className="crew-appeal" key={a.id}>
              <div><Person name={a.username} slug={slug} about={a.text ?? undefined} /></div>
              <Button disabled={settled.busy !== null} onClick={() => settle(a, false)}>{t("Keep the ban", "Yasak kalsın")}</Button>
              <Button variant="primary" disabled={settled.busy !== null} onClick={() => settle(a, true)}>{t("Let back in", "Geri al")}</Button>
            </article>
          ))}
        </>
      )}
      <Loaded query={query} empty={t("Nobody is banned or timed out.", "Yasaklı ya da susturulmuş kimse yok.")}>{(list) => {
        const needle = nameOf(find).toLowerCase();
        const shown = list.filter((b) => b.username.toLowerCase().includes(needle));
        return (
          <>
            <Find value={find} label={t(`Search ${fmtInt(list.length)} people`, `${fmtInt(list.length)} kişide ara`)} onChange={setFind} />
            <ul className="crew-list">{shown.slice(0, 100).map((b) => (
              <li key={b.username}>
                <Person name={b.username} slug={slug} about={[b.until ? t(`until ${clock.format(Date.parse(b.until))}`, `${clock.format(Date.parse(b.until))} bitiyor`) : t("for good", "kalıcı"), b.reason, b.by && `@${b.by}`, b.at && fmtAgo(b.at)].filter(Boolean).join(" · ")} />
                <Button disabled={busy !== null} onClick={() => void change(b.username, () => punish(slug, b.username, "unban"), "")}>{t("Lift", "Kaldır")}</Button>
              </li>
            ))}</ul>
            {!shown.length && <p className="ctl-note">{t("Nobody by that name.", "Bu adda kimse yok.")}</p>}
            {shown.length > 100 && <p className="ctl-note">{t("The newest 100 are shown. Search for the rest.", "En yeni 100 kişi gösteriliyor. Diğerleri için ara.")}</p>}
          </>
        );
      }}</Loaded>
    </>
  );
}
const clock = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Words({ channelId }: ToolProps) {
  const key = `bannedWords:${channelId}`;
  const query = useQuery<string[]>(key, () => api.bannedWords(channelId), 30_000);
  const { busy, change } = useChange(key);
  const set = (word: string, on: boolean) => change(word, () => api.setBannedWord(channelId, word, on), t("Couldn't change the words", "Kelimeler değiştirilemedi"));
  return (
    <>
      <p className="ctl-note">{t("Kick keeps messages with these words out of the chat.", "Kick bu kelimelerin geçtiği mesajları sohbete almaz.")}</p>
      <AddLine label={t("Word to block", "Yasaklanacak kelime")} placeholder={t("Word or phrase", "Kelime ya da söz")} busy={busy !== null} onAdd={(w) => set(w, true)} />
      <Loaded query={query} empty={t("No blocked words yet.", "Henüz yasak kelime yok.")}>{(list) => (
        <ul className="crew-words">{list.map((w) => <li key={w} dir="auto">{w}<button type="button" disabled={busy !== null} aria-label={t(`Allow ${w}`, `${w} serbest kalsın`)} onClick={() => void set(w, false)}><Icon name="x" size={12} /></button></li>)}</ul>
      )}</Loaded>
    </>
  );
}

const ROLE_NAMES = [["moderator", t("Mods", "Moderatör")], ["vip", "VIP"], ["og", "OG"]] as const;
function Team({ slug }: ToolProps) {
  const [role, setRole] = useState<TeamRole>("moderator");
  const key = `team:${slug}:${role}`;
  const query = useQuery<string[]>(key, () => api.rolePeople(slug, role), 30_000);
  const { busy, change } = useChange(key);
  const set = (name: string, on: boolean) => change(name, () => api.setRole(slug, role, name, on), t("Couldn't change the role", "Rol değiştirilemedi"));
  return (
    <>
      <Segmented label={t("Role", "Rol")} value={role} options={ROLE_NAMES} onChange={setRole} />
      <AddLine key={role} label={t("Username", "Kullanıcı adı")} placeholder={t("@username", "@kullanıcı")} busy={busy !== null} onAdd={(n) => set(nameOf(n), true)} />
      <Loaded query={query} empty={t("Nobody has this role.", "Bu rolde kimse yok.")}>{(list) => (
        <ul className="crew-list">{list.map((n) => (
          <li key={n}><Person name={n} slug={slug} />
            <SureButton name={t("Remove", "Çıkar")} sure={t("Remove the role?", "Rol alınsın mı?")} disabled={busy !== null} onSure={() => void set(n, false)} /></li>
        ))}</ul>
      )}</Loaded>
    </>
  );
}

const GOAL_NAMES: Record<string, string> = { followers: t("Followers", "Takipçi"), subscriptions: t("Subscriptions", "Abonelik"), kicks: "KICKs" };
const TERMS = [[0, t("In total", "Toplam")], [1, t("1 day", "1 gün")], [7, t("7 days", "7 gün")], [30, t("30 days", "30 gün")]] as const;
function Goals({ slug }: ToolProps) {
  const key = `goals:${slug}`;
  const query = useQuery<ChannelGoal[]>(key, () => api.goals(slug), 15_000);
  const { busy, change } = useChange(key);
  const open = Object.keys(GOAL_NAMES).filter((k) => !query.data?.some((g) => g.kind === k));
  const [wanted, setKind] = useState("followers");
  const kind = open.includes(wanted) ? wanted : open[0];
  const [target, setTarget] = useState("");
  const [term, setTerm] = useState(0);
  // Kick counts KICKs only from a goal's start.
  const terms = kind === "kicks" ? TERMS.filter(([d]) => d) : TERMS;
  const days = terms.some(([d]) => d === term) ? term : terms[0][0];
  const n = Number(target);
  return (
    <>
      {query.data?.map((g) => (
        <div className="crew-goal" key={g.id}>
          <div className="crew-who"><b>{GOAL_NAMES[g.kind] ?? g.kind}</b>{g.ends && <small>{t(`until ${clock.format(Date.parse(g.ends))}`, `${clock.format(Date.parse(g.ends))} bitiyor`)}</small>}</div>
          <SureButton name={t("End", "Bitir")} sure={t("End the goal?", "Hedef bitirilsin mi?")} disabled={busy !== null} onSure={() => void change(g.id, () => api.endGoal(slug, g.id), t("Couldn't end the goal", "Hedef bitirilemedi"))} />
          <strong className="tnum">{fmtInt(g.now)}<small> / {fmtInt(g.target)}</small></strong>
          <i aria-hidden="true"><i style={{ width: `${Math.min(100, (g.now / g.target) * 100)}%` }} /></i>
          <p className="ctl-note tnum">{g.now >= g.target ? t("Reached", "Hedefe ulaşıldı") : t(`${fmtInt(g.target - g.now)} to go`, `${fmtInt(g.target - g.now)} kaldı`)}</p>
        </div>
      ))}
      {!query.data && <Loaded query={query} empty="">{() => null}</Loaded>}
      {query.data && kind && (
        <form className="crew-form" onSubmit={(e) => {
          e.preventDefault();
          if (n > 0) void change("new", () => api.startGoal(slug, kind, n, days || null), t("Couldn't set the goal", "Hedef konamadı")).then((ok) => ok && setTarget(""));
        }}>
          <h4>{t("New goal", "Yeni hedef")}</h4>
          <p className="ctl-note">{t("Everyone on Kick sees these goals in the chat.", "Bu hedefleri Kick'te herkes sohbette görür.")}</p>
          {open.length > 1 && <Segmented label={t("Goal", "Hedef")} value={kind} options={open.map((k) => [k, GOAL_NAMES[k]] as const)} onChange={setKind} />}
          <Segmented label={t("Counted", "Sayım")} value={days} options={terms} onChange={setTerm} />
          <div className="crew-add">
            <input className="tnum" inputMode="numeric" value={target} aria-label={t("Target", "Hedef sayı")} placeholder={days ? t("New ones to reach", "Kaç yeni?") : t("Total to reach", "Toplam kaç?")} onChange={(e) => setTarget(e.target.value.replace(/\D/g, "").slice(0, 8))} />
            <Button type="submit" variant="primary" disabled={busy !== null || !n}>{t("Set", "Hedef koy")}</Button>
          </div>
        </form>
      )}
    </>
  );
}

/** Kick refuses a raid with fewer viewers than this. */
const RAID_MIN = 5;
/** With fewer live follows than this, channels in the same category are offered too. */
const FEW = 6;
type Target = { slug: string; name: string; avatar: string | null; picture: string | null; viewers: number | null; category: Category | null; title: string };

function TargetRow({ c, on, onPick }: { c: Target; on: boolean; onPick: () => void }) {
  return (
    <li><button type="button" className="raid-to" aria-pressed={on} onClick={onPick}>
      <Img src={c.picture} className="raid-pic" fallback={<Icon name="tv" size={18} />} />
      <div className="crew-who"><b>{c.name}</b><small>{c.category?.name ?? c.title}</small>{c.viewers !== null && <small className="tnum">{t(`${fmtInt(c.viewers)} viewers`, `${fmtInt(c.viewers)} izleyici`)}</small>}</div>
    </button></li>
  );
}

function Raid({ slug }: ToolProps) {
  const me = useMe();
  const followed = useQuery<FollowedChannel[]>(me && `followed:${me.id}`, () => api.followedList(), 90_000);
  const { data: info } = useQuery<StreamInfo>(`streamInfo:${slug}`, () => api.streamInfo(slug), 60_000);
  const { data: own } = useQuery<Channel>(`channel:${slug}`, () => api.channelGet(slug), 60_000);
  const hidden = usePref("streamerHideViewers");
  const [find, setFind] = useState("");
  const [asked, setAsked] = useState("");
  const [picked, setPicked] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const needle = nameOf(find).toLowerCase();
  const live: Target[] = (followed.data ?? []).filter((c) => c.live && c.slug !== slug).map(({ live, ...c }) => ({ ...c, picture: live!.thumbnail, viewers: live!.viewers, category: live!.category, title: live!.title }));
  const category = followed.data && live.length < FEW ? info?.category?.slug : undefined;
  const near = useQuery<Page<LiveCard>>(category ? `raidNear:${category}:${info!.language}` : null, () => api.livestreams({ category, language: info!.language ?? undefined }), 60_000);
  const others: Target[] = (near.data?.items ?? []).filter((c) => c.slug !== slug && !live.some((l) => l.slug === c.slug)).slice(0, 12)
    .map((c) => ({ ...c, picture: c.thumbnail, viewers: c.viewersHidden ? null : c.viewers }));
  const matches = (list: Target[]) => needle ? list.filter((c) => c.slug.includes(needle) || c.name.toLowerCase().includes(needle)) : list;
  const [mine, same] = [matches(live), matches(others)];
  // Any other channel is looked up by its name once the typing stops.
  useEffect(() => {
    const wanted = /^[a-z0-9_-]{2,}$/.test(needle) && needle !== slug ? needle : "";
    const timer = window.setTimeout(() => setAsked(wanted), 450);
    return () => window.clearTimeout(timer);
  }, [needle, slug]);
  const known = [...mine, ...same].some((c) => c.slug === asked);
  const typed = useQuery<Channel>(asked && asked === needle && !known ? `channel:${asked}` : null, () => api.channelGet(asked), 60_000);
  const hit: Target | null = typed.data?.live ? { slug: typed.data.slug, name: typed.data.name, avatar: typed.data.avatar, picture: typed.data.live.thumbnail, viewers: typed.data.live.viewers, category: typed.data.live.category, title: typed.data.live.title } : null;
  const few = own && (own.live?.viewers ?? 0) < RAID_MIN;
  const go = async () => {
    if (!picked || busy) return;
    setBusy(true);
    try {
      await api.raid(slug, picked.slug);
      toast(t(`Raiding ${picked.name}`, `${picked.name} kanalına raid gidiyor`));
    } catch (e) {
      handleSessionError(e, t("Couldn't start the raid", "Raid başlatılamadı"));
    } finally {
      setBusy(false);
    }
  };
  const rows = (list: Target[]) => <ul className="crew-list crew-wide">{list.map((c) => <TargetRow key={c.slug} c={c} on={picked?.slug === c.slug} onPick={() => setPicked(c)} />)}</ul>;
  const nothing = !mine.length && !same.length && !hit;
  return (
    <Sheet title="Raid" foot={(
      <footer className="raid-go" aria-busy={busy}>
        {picked ? <Avatar src={picked.avatar} name={picked.name} size={40} /> : <Icon name="raid" size={20} />}
        <div className="crew-who"><b>{picked?.name ?? t("Pick a channel", "Bir kanal seç")}</b>
          <small>{few ? own.live ? t(`Kick wants at least ${RAID_MIN} viewers`, `Kick en az ${RAID_MIN} izleyici ister`) : t("Opens while you're live", "Yayındayken açılır") : own?.live && !hidden ? t(`${fmtInt(own.live.viewers)} viewers go along`, `${fmtInt(own.live.viewers)} izleyici gider`) : t("Your viewers go along", "İzleyicilerin oraya gider")}</small></div>
        <SureButton key={picked?.slug} className="btn-go" name={t("Raid", "Raid at")} sure={t("Sure?", "Emin misin?")} disabled={!picked || busy || !own || few} onSure={() => void go()} />
      </footer>
    )}>
      <Find value={find} label={t("Find a channel", "Kanal ara")} onChange={setFind} />
      {!followed.data && !followed.error && <><Skel h={63} r={10} /><Skel h={63} r={10} /><Skel h={63} r={10} /></>}
      {hit && rows([hit])}
      {mine.length > 0 && rows(mine)}
      {same.length > 0 && <><h4>{t(`Live in ${info?.category?.name}`, `${info?.category?.name} yayınları`)}</h4>{rows(same)}</>}
      {nothing && followed.data && <p className="ctl-note" role="status">{!needle ? t("None of the channels you follow is live. Write a name.", "Takip ettiklerinden yayında olan yok. Bir ad yaz.")
        : typed.data ? t(`${typed.data.name} is offline.`, `${typed.data.name} şu an yayında değil.`) : typed.error ? t("No channel by that name.", "Bu adda kanal yok.") : t("Looking…", "Aranıyor…")}</p>}
    </Sheet>
  );
}

const PAGES: Record<Exclude<ToolId, "raid" | "videos">, (p: ToolProps) => ReactNode> = { rewards: Rewards, bans: Bans, words: Words, goals: Goals, team: Team };

export function CrewTool({ id, owner, ...props }: ToolProps & { id: ToolId; owner: boolean }) {
  if (id === "raid") return <Raid {...props} />;
  const title = TOOLS.find((x) => x.id === id)!.name;
  // A moderator can only delete clips; the broadcasts are the owner's.
  if (id === "videos") return <Sheet title={owner ? title : t("Clips", "Klipler")}><OwnVideos slug={props.slug} owner={owner} /></Sheet>;
  const Page = PAGES[id];
  return <Sheet title={title}><Page {...props} /></Sheet>;
}
