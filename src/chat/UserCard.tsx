import { useLayoutEffect, useState, type CSSProperties } from "react";
import { api } from "../api/commands";
import type { ChannelUser, ChatMessage } from "../api/types";
import { nameColor } from "../lib/color";
import { fmtAge, fmtDate } from "../lib/format";
import { t } from "../lib/i18n";
import { fetchQuery, updateQueryData, useQuery } from "../lib/query";
import { useStore } from "../lib/store";
import { closePanel } from "../shell/panels";
import { copyText, kickUrl, openExternal } from "../state/actions";
import { useMe } from "../state/auth";
import { roomOf } from "../state/chat";
import { library, setNote } from "../state/library";
import { prefs } from "../state/prefs";
import { navigate } from "../state/router";
import { toast } from "../state/toasts";
import { Avatar, Button, IconButton, Skel } from "../ui/common";
import { Icon, type IconName } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { Tokens } from "./Message";
import { Moderate } from "./Moderate";

/** Adds or removes a username in one of the chat lists. */
export function toggleUser(list: "chatMutedUsers" | "chatFriends", username: string): boolean {
  const name = username.toLowerCase();
  const cur = prefs.get()[list];
  const on = !cur.includes(name);
  prefs.set({ [list]: on ? [...cur, name] : cur.filter((u) => u !== name) });
  return on;
}

export function UserCard({ username, slug, anchor }: { username: string; slug: string; anchor: DOMRect }) {
  const me = useMe();
  // The notices make room for it.
  useLayoutEffect(() => {
    document.documentElement.dataset.card = "";
    return () => { delete document.documentElement.dataset.card; };
  }, []);
  const { log, logVersion, tools } = roomOf(slug);
  const key = username.toLowerCase();
  const userKey = `user:${slug}:${key}`;
  const loadUser = () => api.channelUser(slug, username);
  const user = useQuery(userKey, loadUser, me ? 0 : 5 * 60_000);
  useStore(logVersion, (s) => s.v);
  const person = log.people.get(key);
  const muted = useStore(prefs, (s) => s.chatMutedUsers.includes(key));
  const friend = useStore(prefs, (s) => s.chatFriends.includes(key));
  const [note, setText] = useState(library.get().notes[key] ?? "");
  const u = user.data;
  const day = (iso: string) => `${fmtDate(iso)} · ${fmtAge(iso)}`;
  const facts: [IconName, string, string][] = u
    ? [
        ["heart", t("Following", "Takip"), u.owner ? t("Channel owner", "Kanalın sahibi") : u.followingSince ? day(u.followingSince) : t("Not following", "Takip etmiyor")],
        ["star", t("Subscription", "Abonelik"), u.subscribedMonths
          ? t(`${u.subscribedMonths} ${u.subscribedMonths === 1 ? "month" : "months"}`, `${u.subscribedMonths} ay`)
          : t("None", "Yok")],
        ["user", t("Joined Kick", "Kick’e katıldı"), u.createdAt ? day(u.createdAt) : t("Unknown", "Bilinmiyor")],
      ]
    : [];
  const [role, roleIcon]: [string, IconName | null] = u?.banned ? [t("Banned or timed out", "Yasaklı veya susturulmuş"), "ban"]
    : u?.owner ? [t("Broadcaster", "Yayıncı"), "broadcast"]
    : u?.moderator ? [t("Moderator", "Moderatör"), "shield"]
    : [u && u.subscribedMonths ? t("Subscriber", "Abone") : t("Viewer", "İzleyici"), null];
  const said: ChatMessage[] = [];
  for (let i = log.entries.length - 1; person && i >= 0 && said.length < Math.min(3, person.count); i--) {
    const e = log.entries[i];
    if (!e.deleted && e.m.user.username.toLowerCase() === key) said.unshift(e.m);
  }
  const toLog = () => {
    tools.set({ tab: "log", query: "", user: username });
    closePanel();
  };
  const toggle = (icon: IconName, label: string, tip: string, run: () => void, on: boolean) => (
    <button type="button" className="uc-toggle" aria-pressed={on} aria-label={label} data-tip={tip} onClick={run}><Icon name={icon} size={17} /></button>
  );
  const color = nameColor(person?.color ?? null, username);

  return (
    <Popover anchor={anchor} onClose={closePanel} className="usercard" label={username} side="left">
      <header className="uc-head" style={{ "--who": color } as CSSProperties}>
        <span className="uc-band" />
        <Avatar src={u?.avatar ?? null} name={username} size={76} />
        <div className="uc-corner">
          <IconButton variant="glyph" icon="copy" tip={t("Copy username", "Kullanıcı adını kopyala")} onClick={() => void copyText(username, t("Username copied", "Kullanıcı adı kopyalandı"))} />
          <IconButton variant="glyph" icon="external" tip={t("Open on kick.com", "kick.com'da aç")} onClick={() => openExternal(kickUrl(u?.slug ?? key))} />
          <IconButton variant="glyph" icon="close" tip={t("Close", "Kapat")} tipKey="Esc" onClick={closePanel} />
        </div>
        <h2 style={{ color }}>{username}</h2>
        <p data-role={u?.banned ? "banned" : u?.owner ? "owner" : u?.moderator ? "moderator" : undefined}>{roleIcon && <Icon name={roleIcon} size={14} />}{role}</p>
      </header>
      <div className="uc-go">
        <Button icon="tv" onClick={() => {
          closePanel();
          navigate({ name: "channel", slug: u?.slug ?? key.replace(/_/g, "-") });
        }}>{t("Go to channel", "Kanalına git")}</Button>
        {toggle("star", t("Highlight messages", "Mesajlarını öne çıkar"), friend ? t("Stop highlighting", "Öne çıkarmayı bırak") : t("Highlight messages", "Mesajlarını öne çıkar"), () => toast(toggleUser("chatFriends", username)
          ? t(`Highlighting messages from ${username}`, `${username} öne çıkarılacak`)
          : t(`Stopped highlighting messages from ${username}`, `${username} artık öne çıkmıyor`)), friend)}
        {toggle("eyeOff", t("Hide messages", "Mesajlarını gizle"), muted ? t("Show messages again", "Mesajlarını yeniden göster") : t("Hide messages", "Mesajlarını gizle"), () => toast(toggleUser("chatMutedUsers", username)
          ? t(`Hid ${username}`, `${username} gizlendi`)
          : t(`${username} is visible again`, `${username} yeniden görünüyor`)), muted)}
      </div>
      {user.error ? (
        <div className="field-hint uc-failed">
          {t("Couldn't load user details", "Bilgiler alınamadı")}
          <button type="button" className="link" onClick={user.reload}>{t("Retry", "Tekrar dene")}</button>
        </div>
      ) : (
        <dl className="uc-facts tnum">
          {u ? facts.map(([icon, k, v]) => <div key={k}><dt><Icon name={icon} size={15} />{k}</dt><dd>{v}</dd></div>)
            : [0, 1, 2].map((i) => <div key={i}><Skel h={12} w="32%" /><Skel h={12} w="44%" /></div>)}
        </dl>
      )}
      <section className="uc-said">
        <button type="button" disabled={!person} onClick={toLog}>
          <b>{person ? t(`${person.count} ${person.count === 1 ? "message" : "messages"} this session`, `Bu oturumda ${person.count} mesaj`) : t("No messages this session", "Bu oturumda mesajı yok")}</b>
          {person && <span>{t("All", "Tümü")}<Icon name="chevronRight" size={11} /></span>}
        </button>
        {said.map((m) => <p key={m.id}><Tokens message={m} /></p>)}
      </section>
      <label className="uc-note">
        <Icon name="pencil" size={15} />
        <textarea
          rows={1}
          aria-label={t("Private note", "Özel not")}
          placeholder={t("A note only you can see", "Yalnızca senin göreceğin bir not")}
          value={note}
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            setNote(username, e.target.value);
          }}
        />
      </label>
      {me && u && !user.error && !u.owner && !u.moderator && u.slug !== slug &&
        me.id !== u.id && me.username.toLowerCase() !== key && u.username.toLowerCase() === key && (
          <Moderate
            key={`${slug}:${me.id}:${u.id}`}
            slug={slug}
            me={me}
            target={u}
            onApplied={(banned) => {
              updateQueryData<ChannelUser>(userKey, (prev) => ({ ...prev, banned }));
              void fetchQuery(userKey, loadUser).catch(() => {});
            }}
          />
        )}
    </Popover>
  );
}
