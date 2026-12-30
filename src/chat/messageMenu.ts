import type { KeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import type { ChatMessage } from "../api/types";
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
  const items: MenuItem[] = [{ header: `@${name} · #${slug}` }];
  if (actions.replayStart === undefined) {
    const profile: MenuItem = { label: t("Profile and notes", "Profil ve notlar"), icon: "user", onSelect: () => openUser(anchor, name, slug) };
    const room = roomOf(slug);
    if (onDelete) {
      const active = restriction(room.log.actions, name);
      const canAct = () => {
        if (room.chat.get().target?.slug === slug && auth.get().me?.username === me &&
            anchor.closest("[data-moderation]") && restriction(room.log.actions, name)?.id === active?.id) return true;
        toast(t("Chat or restriction changed. Reopen the menu.", "Sohbet veya kısıtlama değişti. Menüyü yeniden aç."));
        return false;
      };
      items.push({ label: t("Message history", "Mesaj geçmişi"), icon: "history", onSelect: () => {
        if (room.chat.get().target?.slug === slug) room.tools.set({ tab: "log", user: name, query: "" });
      } });
      if (!deleted) {
        const current = activePin(room)?.message.id;
        const pin = (minutes: number | null) => {
          if (!canAct() || room.log.byId.get(m.id)?.deleted) return;
          if (room.chat.get().rows.some((row) => row.kind === "msg" && row.id === m.id && row.deleted)) return;
          void changePin(room, m, minutes, current);
        };
        if (current === m.id) {
          items.push({ label: unpinLabel, icon: "pin", onSelect: () => pin(null) });
        } else {
          items.push({
            label: current ? t("Replace pinned message", "Sabit mesajı değiştir") : t("Pin message", "Mesajı sabitle"),
            icon: "pin",
            submenu: [
              { header: t(`Pin @${name}’s message for`, `@${name} · Sabitleme süresi`) },
              ...[1, 5, 10, 30, 60, 1440].map((minutes) => ({ label: minutesText(minutes), onSelect: () => pin(minutes) })),
            ],
          });
        }
        items.push({ label: deleteLabel, icon: "trash", onSelect: () => {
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
            label: t(`Time out for ${minutesText(min)}`, `${minutesText(min)} sustur`), icon: "clock",
            onSelect: () => { if (canAct()) void punish(slug, name, "timeout", min, reason); },
          }));
          items.push(...timeouts(null));
          if (modTimes.length) items.push({ label: t("Timeout with reason", "Gerekçeli sustur"), icon: "shield", submenu: [
            { header: `@${name} · ${t("Reason", "Gerekçe")}` },
            ...modReasons.map((reason) => ({ label: reason, submenu: [{ header: `@${name} · ${reason}` }, ...timeouts(reason)] })),
          ] });
          items.push({ label: t("Permanent ban", "Kalıcı yasak"), icon: "ban", danger: true, submenu: [
            { header: t(`Permanently ban @${name}?`, `@${name} kalıcı yasaklansın mı?`) },
            ...[null, ...modReasons].map((reason): MenuItem => ({
              label: t("Confirm ban", "Yasağı onayla"), hint: reason ?? t("No reason", "Gerekçesiz"), danger: true,
              onSelect: () => { if (canAct()) void punish(slug, name, "ban", null, reason); },
            })),
          ] });
        }
        items.push({ ...profile, label: t("Profile, notes and custom reason…", "Profil, not ve özel gerekçe…") });
      } else items.push(profile);
      items.push({ sep: true });
    } else items.push(profile);
  }
  if (onReply && !deleted) items.push({ label: replyLabel, icon: "reply", onSelect: () => onReply(m) });
  if (me && onMention) items.push({ label: t("Mention", "Bahset"), icon: "chat", onSelect: () => onMention(name) });
  if (!deleted) items.push({ label: t("Copy message", "Mesajı kopyala"), icon: "copy", onSelect: () => void copyText(plainText(m.tokens), t("Message copied", "Mesaj kopyalandı")) });
  items.push(
    { label: t("Copy username", "Kullanıcı adını kopyala"), icon: "copy", onSelect: () => void copyText(name, t("Username copied", "Kullanıcı adı kopyalandı")) },
    { sep: true },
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
