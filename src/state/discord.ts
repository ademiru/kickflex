import { invoke } from "@tauri-apps/api/core";
import { t } from "../lib/i18n";
import { player, sourceThumb, sourceTitle } from "./player";
import { prefs } from "./prefs";

/** Discord takes a handful of changes in twenty seconds; hopping between channels sends only the last. */
const SETTLE_MS = 2_000;

export const discordReady = () => invoke<boolean>("discord_ready").catch(() => false);

/** Shows the stream being watched on the viewer's Discord profile while they want that. */
export function initDiscord(): () => void {
  let timer: number | undefined;
  let sent = "null";
  const send = () => {
    window.clearTimeout(timer);
    timer = undefined;
    const { source, intent } = player.get();
    const watching = prefs.get().discord && source && intent ? {
      channel: source.channel.name,
      slug: source.channel.slug,
      title: sourceTitle(source) ?? "",
      category: (source.kind === "live" ? source.live.category : source.kind === "vod" ? source.vod.category : source.clip.category)?.name ?? null,
      picture: source.channel.avatar ?? sourceThumb(source) ?? null,
      since: source.kind === "live" ? Date.parse(source.live.startedAt) || null : null,
      button: t("Watch on Kick", "Kick'te izle"),
    } : null;
    const next = JSON.stringify(watching);
    if (next === sent) return;
    sent = next;
    void invoke("discord_show", { watching }).catch(() => {});
  };
  let unsubscribe: (() => void) | undefined;
  const later = () => { timer ??= window.setTimeout(send, SETTLE_MS); };
  const sync = () => {
    if (prefs.get().discord && !unsubscribe) {
      unsubscribe = player.subscribe(later);
      later();
    } else if (!prefs.get().discord && unsubscribe) {
      unsubscribe();
      unsubscribe = undefined;
      send();
    }
  };
  const off = prefs.subscribe(sync);
  sync();
  return () => {
    window.clearTimeout(timer);
    unsubscribe?.();
    off();
  };
}
