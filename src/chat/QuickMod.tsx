import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { ChatUser, Me } from "../api/types";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { useMe } from "../state/auth";
import { useRoom } from "../state/chat";
import type { Entry } from "../state/chatLog";
import { usePref } from "../state/prefs";
import { Icon } from "../ui/Icon";
import { plainText } from "./messageText";
import { isProtected, minutesText, modReasons, punish, restriction } from "./modActions";
import "./quickMod.css";

const protectedLabel = t("Protected", "Korumalı");

// Only real senders from the bounded room log. A deleted message can identify a sender,
// but its contents must not appear in the preview.
function recent(entries: Entry[], query: string) {
  const needle = query.trim().replace(/^@/, "").toLowerCase().replace(/i\u0307|ı/g, "i");
  const found = new Map<string, ChatUser>();
  for (let i = entries.length - 1; i >= 0; i--) {
    const user = entries[i].m.user;
    const key = user.username.toLowerCase();
    if (!key.includes(needle) || found.has(key)) continue;
    if (key === needle) return [user, ...found.values()].slice(0, 3);
    if (found.size < 3) found.set(key, user);
    if (!needle && found.size === 3) break;
  }
  return [...found.values()];
}

function targetInfo(entries: Entry[], user: ChatUser, me: Me, slug: string) {
  const key = user.username.toLowerCase();
  let blocked = user.id === me.id || user.slug.toLowerCase() === slug.toLowerCase();
  let seen = false;
  for (let i = entries.length - 1; i >= 0; i--) {
    const { m, deleted } = entries[i];
    if (m.user.username.toLowerCase() !== key) continue;
    seen = true;
    blocked ||= m.user.id !== user.id || isProtected(m, me.username);
    if (!deleted) return { blocked, message: m };
  }
  return { blocked: blocked || !seen, message: null };
}

export function QuickMod({ slug }: { slug: string }) {
  const me = useMe();
  const { log, logVersion, chat } = useRoom();
  useStore(logVersion, (s) => s.v);
  useStore(logVersion, (s) => s.actions);
  useStore(logVersion, (s) => s.deletedCount);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState<ChatUser | null>(null);
  const [selected, setSelected] = useState<ChatUser | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const times = usePref("modTimes");
  const matches = selected ? [] : recent(log.entries, query);
  const index = cursor ? matches.findIndex((u) => u.username === cursor.username) : query ? 0 : -1;
  useLayoutEffect(() => {
    if (selected) input.current?.select();
  }, [selected]);
  const active = selected && restriction(log.actions, selected.username);
  const until = active?.until;
  const [, refresh] = useState(0);
  useEffect(() => {
    if (until == null) return;
    const timer = window.setTimeout(() => refresh((n) => n + 1), until - Date.now() + 1);
    return () => window.clearTimeout(timer);
  }, [until]);
  if (!me) return null;
  const info = selected && targetInfo(log.entries, selected, me, slug);
  const preview = info?.message && plainText(info.message.tokens);
  const label = t("Find a recent chatter", "Son yazanlarda ara");

  function reset(value: string) {
    setQuery(value);
    setCursor(null);
    setSelected(null);
    setReason(null);
    setConfirm(false);
  }

  function choose(user: ChatUser) {
    setSelected(user);
    setQuery(`@${user.username}`);
  }

  async function apply(action: "timeout" | "ban" | "unban", minutes: number | null = null) {
    // Log changes arrive before the throttled view refresh. Recheck before acting.
    if (busy || !selected || !me || chat.get().target?.slug !== slug || targetInfo(log.entries, selected, me, slug).blocked) return;
    if (restriction(log.actions, selected.username)?.id !== active?.id || (action === "ban" && !confirm)) return;
    setBusy(true);
    const done = await punish(slug, selected.username, action, minutes, action === "unban" ? null : reason);
    setBusy(false);
    if (done) {
      reset("");
      input.current?.focus();
    }
  }

  return (
    <section className="quick-mod" aria-labelledby={`${id}-title`} onKeyDown={(e) => {
      if (e.key !== "Escape" || busy || (!query && !cursor)) return;
      e.stopPropagation();
      e.preventDefault();
      if (confirm) setConfirm(false);
      else reset("");
      input.current?.focus();
    }}>
      <h3 className="tool-head" id={`${id}-title`}>{t("Quick moderation", "Hızlı moderasyon")}</h3>
      <div className="tool-search">
        <Icon name="search" size={14} />
        <input ref={input} role="combobox" aria-label={label} aria-autocomplete="list" aria-expanded={!selected}
          aria-controls={selected ? undefined : id} aria-activedescendant={matches[index] ? `${id}-${index}` : undefined}
          placeholder={`@ ${label}`} spellCheck={false} autoComplete="off" readOnly={busy} value={query}
          onFocus={(e) => e.currentTarget.select()} onChange={(e) => reset(e.target.value)} onKeyDown={(e) => {
            if (busy || selected || !matches.length || e.nativeEvent.isComposing) return;
            if (e.key === "Enter" && matches[index]) {
              e.preventDefault();
              choose(matches[index]);
            } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              const step = e.key === "ArrowUp" ? -1 : 1;
              const start = index < 0 && step < 0 ? 0 : index;
              setCursor(matches[(start + step + matches.length) % matches.length]);
            }
          }} />
        {query && <button type="button" disabled={busy} aria-label={t("Clear", "Temizle")} onClick={() => {
          reset("");
          input.current?.focus();
        }}><Icon name="x" size={14} /></button>}
      </div>
      <div className="quick-body" aria-busy={busy}>
        {!selected ? (
          <>
            <div role="listbox" aria-label={label} id={id}>
              {matches.map((user, i) => {
                const { blocked, message } = targetInfo(log.entries, user, me, slug);
                return (
                  <button type="button" key={user.username} id={`${id}-${i}`} role="option" tabIndex={-1}
                    aria-selected={index === i} onClick={() => choose(user)}>
                    <strong>@{user.username}</strong><span>{blocked ? protectedLabel : message && plainText(message.tokens)}</span>
                  </button>
                );
              })}
            </div>
            {!matches.length && <p role="status">{query ? t("No matching chatter", "Bu adla yazan yok") : t("Waiting for messages", "Mesaj bekleniyor")}</p>}
          </>
        ) : (
          <>
            <p role="status" title={preview || undefined}>{busy ? t("Applying…", "Uygulanıyor…")
              : info?.blocked ? t("Protected or unavailable user", "Korumalı veya erişilemeyen kullanıcı")
              : preview || t("No visible message", "Görünür mesaj yok")}</p>
            {!info?.blocked && (active ? (
              <div className="quick-row">
                <span>{active.action === "ban" ? t("Banned", "Yasaklı") : t("Timed out", "Susturuldu")}</span>
                <button type="button" data-action="unban" disabled={busy} onClick={() => void apply("unban")}>{t("Lift restriction", "Kısıtlamayı kaldır")}</button>
              </div>
            ) : confirm ? (
              <>
                <strong role="alert">{t(`Permanently ban @${selected.username}?`, `@${selected.username} kalıcı yasaklansın mı?`)}</strong>
                <div className="quick-row">
                  <button type="button" data-action="confirm" disabled={busy} onClick={() => void apply("ban")}>{t("Confirm ban", "Yasağı onayla")}</button>
                  <button type="button" autoFocus disabled={busy} onClick={() => {
                    setConfirm(false);
                    input.current?.focus();
                  }}>{t("Cancel", "Vazgeç")}</button>
                </div>
              </>
            ) : (
              <>
                <div className="quick-row">
                  <span>{t("Reason", "Gerekçe")}</span>
                  {modReasons.map((r) => <button key={r} type="button" disabled={busy} aria-pressed={reason === r}
                    onClick={() => setReason(reason === r ? null : r)}>{r}</button>)}
                </div>
                <div className="quick-row">
                  {!!times.length && <span>{t("Timeout", "Sustur")}</span>}
                  {times.map((min) => <button key={min} type="button" disabled={busy} data-action="timeout"
                    aria-label={t(`Time out for ${minutesText(min)}`, `${minutesText(min)} sustur`)}
                    onClick={() => void apply("timeout", min)}>{minutesText(min)}</button>)}
                  <button type="button" data-action="ban" disabled={busy} onClick={() => setConfirm(true)}>{t("Ban", "Yasakla")}</button>
                </div>
              </>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
