import { api } from "../api/commands";
import type { ChatMessage } from "../api/types";
import { t } from "../lib/i18n";
import { invalidate } from "../lib/query";
import { auth, handleSessionError } from "../state/auth";
import { applyModes, type ChatTarget, type ModRow, type Room } from "../state/chat";
import { activeRestriction } from "../state/chatLog";
import { toast } from "../state/toasts";

export const minutesText = (m: number) =>
  m % 1440 === 0 ? t(`${m / 1440} d`, `${m / 1440} gün`) : m % 60 === 0 ? t(`${m / 60} h`, `${m / 60} sa`) : t(`${m} min`, `${m} dk`);

/** People Kick does not let moderators punish; their messages carry the badge. */
export const isProtected = (m: ChatMessage, me: string | null) =>
  m.user.username.toLowerCase() === me?.toLowerCase() || m.badges.some((b) => b.type === "broadcaster" || b.type === "moderator" || b.type === "staff");

export const modReasons = [t("Spam", "Spam"), t("Insults", "Hakaret"), t("Ads", "Reklam")];

export function restriction(actions: ModRow[], username: string) {
  const key = username.toLowerCase();
  const row = actions.find((r) => r.user.toLowerCase() === key);
  return row && activeRestriction(row, Date.now()) ? row : null;
}

export async function deleteMessage(room: Room, channelId: number, message: ChatMessage) {
  if (room.chat.get().target?.channelId !== channelId) return;
  const key = `delete:${channelId}:${message.id}`;
  if (running.has(key)) return;
  running.add(key);
  try {
    await api.chatDelete(channelId, message.id);
    room.markDeleted(channelId, message.id);
    toast(t(`Deleted @${message.user.username}’s message`, `@${message.user.username} kullanıcısının mesajı silindi`));
  } catch (e) {
    handleSessionError(e, t("Couldn't delete the message", "Mesaj silinemedi"));
  } finally {
    running.delete(key);
  }
}

const running = new Set<string>();

export const unpinLabel = t("Unpin message", "Sabitlemeyi kaldır");

export function activePin(room: Room) {
  const pin = room.chat.get().pinned;
  return pin?.finishAt && Date.parse(pin.finishAt) <= Date.now() ? null : pin;
}

export async function changePin(room: Room, message: ChatMessage, minutes: number | null, expectedId: string | undefined) {
  const { target, pinned } = room.chat.get();
  const me = auth.get().me;
  if (!me || !target) return;
  // Kick removes the channel's current pin, not a specific ID. Never use a stale menu.
  if (activePin(room)?.message.id !== expectedId || (minutes === null && expectedId !== message.id)) {
    toast(t("Pinned message changed. Reopen the menu.", "Sabit mesaj değişti. Menüyü yeniden aç."));
    return;
  }
  const key = `pin:${target.channelId}`;
  if (running.has(key)) return;
  running.add(key);
  try {
    await api.chatPin(target.channelId, target.slug, message.id, minutes);
    const current = room.chat.get();
    if (current.target?.channelId !== target.channelId || auth.get().me?.id !== me.id) return;
    // A realtime event may already have applied this or a newer moderator's change.
    if (current.pinned === pinned && !(minutes && room.log.byId.get(message.id)?.deleted)) {
      room.chat.set({ pinned: minutes === null ? null : { message, finishAt: new Date(Date.now() + minutes * 60_000).toISOString() } });
    }
    toast(minutes === null ? t("Message unpinned", "Sabitleme kaldırıldı")
      : t(`Pinned for ${minutesText(minutes)}`, `Mesaj ${minutesText(minutes)} sabitlendi`));
  } catch (e) {
    handleSessionError(e, minutes === null ? t("Couldn’t unpin the message", "Sabitleme kaldırılamadı")
      : t("Couldn’t pin the message", "Mesaj sabitlenemedi"));
  } finally {
    running.delete(key);
  }
}

/** Acts at once and offers to take it back, instead of asking first. */
export async function punish(slug: string, username: string, action: "timeout" | "ban" | "unban", minutes: number | null = null, reason: string | null = null) {
  const key = `${slug}:${username.toLowerCase()}`;
  if (running.has(key)) return false;
  running.add(key);
  try {
    await api.moderate(slug, username, action, minutes, reason);
    // An open card of theirs follows, also when it is taken back.
    invalidate(`user:${key}`);
    const done = action === "ban" ? t(`@${username} banned`, `@${username} yasaklandı`)
      : action === "unban" ? t(`Restriction lifted for @${username}`, `@${username} için kısıtlama kaldırıldı`)
      : t(`@${username} timed out for ${minutesText(minutes!)}`, `@${username} ${minutesText(minutes!)} susturuldu`);
    toast(done, action === "unban" ? undefined : { label: t("Undo", "Geri al"), run: () => void punish(slug, username, "unban") }, 8000);
    return true;
  } catch (e) {
    handleSessionError(e, t(`Couldn't act on @${username}`, `@${username} için işlem yapılamadı`));
    return false;
  } finally {
    running.delete(key);
  }
}

export type Command =
  | { do: "timeout"; user: string; minutes: number; reason: string | null }
  | { do: "ban"; user: string; reason: string | null }
  | { do: "unban"; user: string }
  | { do: "mode"; mode: "slow" | "followers" | "subscribers" | "emotes"; on: boolean; value: number | null }
  | { do: "clear" }
  | { do: "help"; usage: string };

/** Commands a moderator can type, as kick.com names them. */
export const COMMANDS = [
  ["/timeout", "/timeout @user 10"],
  ["/ban", "/ban @user"],
  ["/unban", "/unban @user"],
  ["/clear", "/clear"],
  ["/slow", "/slow 10 · /slow off"],
  ["/followonly", "/followonly 10 · /followonly off"],
  ["/subonly", "/subonly on · /subonly off"],
  ["/emoteonly", "/emoteonly on · /emoteonly off"],
] as const;

/** `null` for anything that is not one of our commands: it goes to chat as typed. */
export function parseCommand(text: string): Command | null {
  const [name, ...args] = text.trim().split(/\s+/);
  const usage = COMMANDS.find(([c]) => c === name.toLowerCase())?.[1];
  if (!usage) return null;
  const help: Command = { do: "help", usage };
  const user = args[0]?.replace(/^@/, "") ?? "";
  const named = /^[A-Za-z0-9_-]{1,100}$/.test(user);
  const whole = (s: string | undefined) => (s && /^\d{1,5}$/.test(s) ? Number(s) : null);
  const off = args[0]?.toLowerCase() === "off";
  switch (name.toLowerCase()) {
    case "/timeout": {
      const given = whole(args[1]);
      const minutes = given ?? 10;
      if (!named || minutes < 1 || minutes > 10_080) return help;
      return { do: "timeout", user, minutes, reason: args.slice(given === null ? 1 : 2).join(" ").slice(0, 255) || null };
    }
    case "/ban":
      return named ? { do: "ban", user, reason: args.slice(1).join(" ").slice(0, 255) || null } : help;
    case "/unban":
      return named ? { do: "unban", user } : help;
    case "/clear":
      return args.length ? help : { do: "clear" };
    case "/slow":
    case "/followonly": {
      const mode = name.toLowerCase() === "/slow" ? "slow" : "followers";
      if (off) return { do: "mode", mode, on: false, value: null };
      const value = args[0] === undefined || args[0].toLowerCase() === "on" ? (mode === "slow" ? 5 : 0) : whole(args[0]);
      const ok = value !== null && (mode === "slow" ? value >= 1 && value <= 120 : value <= 10_080);
      return ok ? { do: "mode", mode, on: true, value } : help;
    }
    default: {
      const on = args[0] === undefined || args[0].toLowerCase() === "on";
      if (!on && !off) return help;
      return { do: "mode", mode: name.toLowerCase() === "/subonly" ? "subscribers" : "emotes", on, value: null };
    }
  }
}

export async function runCommand(c: Command, target: Pick<ChatTarget, "channelId" | "slug">) {
  if (c.do === "help") toast(`${t("Usage", "Kullanım")}: ${c.usage}`);
  else if (c.do === "clear") {
    try {
      await api.chatClear(target.slug);
    } catch (e) {
      handleSessionError(e, t("Couldn't clear the chat", "Sohbet temizlenemedi"));
    }
  } else if (c.do === "mode") {
    try {
      applyModes(target.channelId, await api.chatMode(target.channelId, c.mode, c.on, c.value));
    } catch (e) {
      handleSessionError(e, t("Couldn't change the chat mode", "Sohbet modu değiştirilemedi"));
    }
  } else await punish(target.slug, c.user, c.do, c.do === "timeout" ? c.minutes : null, c.do === "unban" ? null : c.reason);
}
