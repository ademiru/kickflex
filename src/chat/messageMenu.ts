import type { KeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import type { ChatMessage } from "../api/types";
import { nameColor } from "../lib/color";
import { t } from "../lib/i18n";
import { openUser } from "../shell/panels";
import { copyText } from "../state/actions";
import { auth } from "../state/auth";
import { roomOf } from "../state/chat";
import { toast } from "../state/toasts";
import { openMenu, type MenuItem } from "../ui/Menu";
import type { MessageActions } from "./Message";
import { plainText } from "./messageText";
import { activePin, changePin, isProtected, minutesText, modReasons, punish, restriction, unpinLabel } from "./modActions";
import { toggleUser } from "./UserCard";

export const replyLabel = t("Reply", "Yanıtla");
export const deleteLabel = t("Delete message", "Mesajı sil");

type Actions = Pick<MessageActions, "slug" | "me" | "modTimes" | "onDelete" | "onReply" | "onMention" | "replayStart">;

/** A focused username is the keyboard equivalent of right-clicking anywhere on the row. */
export function messageMenu(e: ReactMouseEvent<HTMLElement> | KeyboardEvent<HTMLButtonElement>, m: ChatMessage, deleted: boolean, actions: Actions) {
  if ("key" in e && e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
  e.preventDefault();
  if ("key" in e && e.repeat) return;
  const { slug, me, onDelete, onMention, onReply, modTimes } = actions;
  const name = m.user.username;
  const anchor = e.currentTarget.querySelector<HTMLElement>(".msg-name") ?? e.currentTarget;
  const items: MenuItem[] = [
    { title: name, about: `#${slug}`, color: nameColor(m.user.color, name) },
    ...(onReply && !deleted ? [{ label: replyLabel, icon: "reply" as const, tile: true, onSelect: () => onReply(m) }] : []),
    ...(me && onMention ? [{ label: t("Mention", "Bahset"), icon: "at" as const, tile: true, onSelect: () => onMention(name) }] : []),
    ...(!deleted ? [{ label: t("Copy", "Kopyala"), icon: "copy" as const, tile: true, onSelect: () => void copyText(plainText(m.tokens), t("Message copied", "Mesaj kopyalandı")) }] : []),
  ];
  if (actions.replayStart === undefined) {
    items.push({ label: t("Profile", "Profil"), icon: "user", tile: true, onSelect: () => openUser(anchor, name, slug) });
    const room = roomOf(slug);
    if (onDelete) {
      const active = restriction(room.log.actions, name);
      const canAct = () => {
        if (room.chat.get().target?.slug === slug && auth.get().me?.username === me &&
            anchor.closest("[data-moderation]") && restriction(room.log.actions, name)?.id === active?.id) return true;
        toast(t("Chat or restriction changed. Reopen the menu.", "Sohbet veya kısıtlama değişti. Menüyü yeniden aç."));
        return false;
      };
      const history: MenuItem = { label: t("Message history", "Mesaj geçmişi"), icon: "history", onSelect: () => {
        if (room.chat.get().target?.slug === slug) room.tools.set({ tab: "log", user: name, query: "" });
      } };
      const onMessage: MenuItem[] = [];
      if (!deleted) {
        const current = activePin(room)?.message.id;
        const pin = (minutes: number | null) => {
          if (!canAct() || room.log.byId.get(m.id)?.deleted) return;
          if (room.chat.get().rows.some((row) => row.kind === "msg" && row.id === m.id && row.deleted)) return;
          void changePin(room, m, minutes, current);
        };
        if (current === m.id) {
          onMessage.push({ label: unpinLabel, icon: "pin", onSelect: () => pin(null) });
        } else {
          onMessage.push({
            label: current ? t("Replace pinned message", "Sabit mesajı değiştir") : t("Pin message", "Mesajı sabitle"),
            icon: "pin",
            submenu: [
              { header: t(`Pin @${name}’s message for`, `@${name} · Sabitleme süresi`) },
              ...[1, 5, 10, 30, 60, 1440].map((minutes) => ({ label: minutesText(minutes), chip: minutesText(minutes), onSelect: () => pin(minutes) })),
            ],
          });
        }
        onMessage.push({ label: deleteLabel, icon: "trash", onSelect: () => {
          if (canAct() && !room.log.byId.get(m.id)?.deleted) onDelete(m);
        } });
      }
      if (!isProtected(m, me) && m.user.slug !== slug && m.user.id !== auth.get().me?.id) {
        if (active) {
          items.push({ label: t("Lift restriction", "Kısıtlamayı kaldır"), icon: "check", submenu: [
            { header: `@${name} · #${slug}` },
            { label: active.action === "ban" ? t("Lift ban", "Yasağı kaldır") : t("End timeout", "Susturmayı kaldır"), icon: "check",
              onSelect: () => { if (canAct()) void punish(slug, name, "unban"); } },
          ] });
        } else {
          const timeouts = (reason: string | null): MenuItem[] => modTimes.map((min) => ({
            label: t(`Time out for ${minutesText(min)}`, `${minutesText(min)} sustur`), chip: minutesText(min),
            onSelect: () => { if (canAct()) void punish(slug, name, "timeout", min, reason); },
          }));
          if (modTimes.length) items.push({ header: t("Time out", "Sustur") }, ...timeouts(null), { label: t("Timeout with a reason", "Gerekçe seçerek sustur"), icon: "clock", submenu: [
            { header: `@${name} · ${t("Reason", "Gerekçe")}` },
            ...modReasons.map((reason) => ({ label: reason, submenu: [{ header: `@${name} · ${reason}` }, ...timeouts(reason)] })),
          ] });
          items.push({ label: t("Permanent ban", "Kalıcı yasak"), icon: "ban", danger: true, submenu: [
            { header: t(`Permanently ban @${name}?`, `@${name} kalıcı yasaklansın mı?`) },
            ...[null, ...modReasons].map((reason): MenuItem => ({
              label: reason ? t(`Ban: ${reason}`, `Yasakla: ${reason}`) : t("Ban without a reason", "Gerekçesiz yasakla"), icon: "ban", danger: true,
              onSelect: () => { if (canAct()) void punish(slug, name, "ban", null, reason); },
            })),
          ] });
        }
        items.push({ sep: true });
      }
      items.push(...onMessage, history);
    }
  }
  // Nothing to press yet when a deleted message is seen in a replay.
  if (!("sep" in items[items.length - 1]) && items.length > 1) items.push({ sep: true });
  items.push(
    { label: t("Copy username", "Kullanıcı adını kopyala"), icon: "copy", onSelect: () => void copyText(name, t("Username copied", "Kullanıcı adı kopyalandı")) },
    { label: t("Hide for me", "Benden gizle"), icon: "eyeOff", onSelect: () => {
      toggleUser("chatMutedUsers", name);
      toast(t(`Hid ${name}`, `${name} gizlendi`), { label: t("Undo", "Geri al"), run: () => toggleUser("chatMutedUsers", name) });
    } },
  );
  if ("clientX" in e && (e.clientX || e.clientY)) {
    openMenu(anchor, items, { point: { x: e.clientX, y: e.clientY } });
  } else {
    const rect = anchor.getBoundingClientRect();
    openMenu(anchor, items, { point: { x: rect.left, y: rect.bottom } });
  }
}
