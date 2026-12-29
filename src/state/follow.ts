import { api, toApiError } from "../api/commands";
import type { Channel, FollowedChannel } from "../api/types";
import { t } from "../lib/i18n";
import { fetchQuery, invalidate, peekQuery, updateQueryData } from "../lib/query";
import { createStore } from "../lib/store";
import { auth, handleSessionError, signIn } from "./auth";
import { toast } from "./toasts";

/** What was last asked for, by channel, until Kick has answered. Buttons show it at once. */
export const pendingFollows = createStore({ map: {} as Record<string, boolean> });

function setPending(slug: string, following: boolean | null) {
  const map = { ...pendingFollows.get().map };
  if (following === null) delete map[slug];
  else map[slug] = following;
  pendingFollows.set({ map });
}

/** For the follow button: the pointer or focus on it means a press is likely. */
export function followHover(following: boolean) {
  const ready = () => {
    if (auth.get().me) api.followReady(!following).catch(() => {});
  };
  return { onPointerEnter: ready, onFocus: ready };
}

const isFollowing = async (slug: string) => (await fetchQuery(`channel:${slug}`, () => api.channelGet(slug))).following;

/** Asks Kick for the change; false when it can't be told whether it happened. */
async function change(slug: string, name: string, next: boolean): Promise<boolean> {
  try {
    await api.followSet(slug, next);
    return true;
  } catch (e) {
    const { kind } = toApiError(e);
    // Sent, but the answer got lost.
    if (kind === "network") {
      if ((await isFollowing(slug).catch(() => null)) === next) return true;
      throw e;
    }
    if (kind !== "rateLimited" && kind !== "blocked") throw e;
    toast(next ? t(`Following ${name} on Kick…`, `${name} Kick üzerinden takip ediliyor…`) : t(`Unfollowing ${name} on Kick…`, `${name} Kick üzerinden takipten çıkarılıyor…`));
    await api.followConfirm(slug, next);
    return (await isFollowing(slug)) === next;
  }
}

function applyFollow(slug: string, name: string, userId: number, following: boolean) {
  const channel = peekQuery<Channel>(`channel:${slug}`);
  updateQueryData<Channel>(`channel:${slug}`, (c) => ({
    ...c,
    following,
    followers: Math.max(0, c.followers + (c.following === following ? 0 : following ? 1 : -1)),
  }));
  updateQueryData<FollowedChannel[]>(`followed:${userId}`, (list) => {
    const others = list.filter((f) => f.slug !== slug);
    if (!following) return others;
    if (others.length < list.length) return list;
    const live = channel?.live ?? null;
    const added = { slug, name, avatar: channel?.avatar ?? null, live };
    return live ? [added, ...list] : [...list, added];
  });
  invalidate("followed");
  invalidate(`standing:${slug}:`);
}

export async function toggleFollow(slug: string, name: string, following: boolean) {
  if (!auth.get().me) {
    if (!(await signIn())) return;
  }
  const userId = auth.get().me?.id;
  if (!userId) return;
  const running = slug in pendingFollows.get().map;
  setPending(slug, !following);
  // The request on its way is followed by this one if it still differs by then.
  if (running) return;

  const same = () => auth.get().me?.id === userId;
  let settled = following;
  try {
    for (let next = !following; next !== settled; next = pendingFollows.get().map[slug] ?? settled) {
      const done = await change(slug, name, next);
      if (!same()) return;
      if (!done) {
        toast(t("Kick hasn't confirmed the change to your follows.", "Kick takip değişikliğini doğrulamadı."), {
          label: t("Try again", "Tekrar dene"),
          run: () => void toggleFollow(slug, name, !next),
        });
        break;
      }
      settled = next;
    }
    if (settled !== following) {
      applyFollow(slug, name, userId, settled);
      toast(settled ? t(`Following ${name}`, `${name} takip ediliyor`) : t(`Unfollowed ${name}`, `${name} takipten çıkarıldı`));
    }
  } catch (e) {
    if (!same()) return;
    if (settled !== following) applyFollow(slug, name, userId, settled);
    handleSessionError(e, settled ? t("Couldn’t unfollow channel", "Takipten çıkılamadı") : t("Couldn’t follow channel", "Takip edilemedi"));
  } finally {
    setPending(slug, null);
  }
}
