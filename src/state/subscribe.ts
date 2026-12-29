import { api, toApiError } from "../api/commands";
import type { ChannelPlans } from "../api/types";
import { t } from "../lib/i18n";
import { invalidate, updateQueryData } from "../lib/query";
import { createStore } from "../lib/store";
import { auth, handleSessionError, signIn } from "./auth";
import { toast } from "./toasts";

/** The channel whose payment window is open. */
export const paying = createStore({ slug: null as string | null });

/**
 * Opens Kick's payment form in a window of its own. Paying happens there; the window closes by
 * itself once Kick counts it, and what a subscription opens here is read again.
 */
export async function subscribe(channel: { id: number; slug: string; name: string }, gift = false) {
  if (!auth.get().me && !(await signIn())) return;
  const me = auth.get().me;
  if (!me) return;
  paying.set({ slug: channel.slug });
  try {
    const done = await api.subscribeOpen(channel.id, channel.slug, gift);
    if (auth.get().me?.id !== me.id) return;
    invalidate(`standing:${channel.slug}:`);
    if (!done) {
      // Kick can take a moment to count a payment made just before closing.
      window.setTimeout(() => invalidate(`standing:${channel.slug}:`), 15_000);
      return;
    }
    invalidate("emotes:");
    toast(gift ? t(`Your gift to ${channel.name}'s community is out`, `${channel.name} topluluğuna hediyen ulaştı`)
      : t(`You're subscribed to ${channel.name}`, `Artık ${channel.name} kanalına abonesin`), undefined, 8000);
  } catch (e) {
    if (toApiError(e).kind === "notFound") {
      // Kick lists a price for these channels too; only its page tells.
      updateQueryData<ChannelPlans>(`plans:${channel.slug}:${me.id}`, () => ({ subscribe: null, gift: null }));
      toast(t(`${channel.name} doesn't sell subscriptions`, `${channel.name} abonelik satmıyor`));
    } else handleSessionError(e, t("Couldn't open Kick's payment page", "Kick'in ödeme sayfası açılamadı"));
  } finally {
    if (paying.get().slug === channel.slug) paying.set({ slug: null });
  }
}
