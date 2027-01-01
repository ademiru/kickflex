import { api } from "../api/commands";
import type { Clip, Page, Vod } from "../api/types";
import { t } from "../lib/i18n";
import { invalidate, updateQueryData } from "../lib/query";
import { handleSessionError } from "./auth";
import { toast } from "./toasts";

export type Owner = { id: number; slug: string };

const videos = (slug: string) => `videos:${slug}`;
export const pinRoomKey = (channelId: number) => `pinRoom:${channelId}`;
export const clipsKey = (slug: string, sort: string) => `clipPages:${slug}:${sort}`;

/** Shown at once; Kick's own list is read again only when it refused. */
async function change(ch: Owner, edit: (list: Vod[]) => Vod[], act: () => Promise<unknown>, done: string | null, failed: string) {
  updateQueryData<Vod[]>(videos(ch.slug), edit);
  try {
    await act();
    if (done) toast(done);
    return true;
  } catch (e) {
    handleSessionError(e, failed);
    invalidate(videos(ch.slug));
    return false;
  }
}

const patch = (id: string, part: Partial<Vod>) => (list: Vod[]) => list.map((v) => (v.id === id ? { ...v, ...part } : v));

const SAID: Record<NonNullable<Vod["access"]>, string> = {
  public: t("Everyone can watch it now", "Artık herkes izleyebilir"),
  subscribers: t("Only subscribers can watch it now", "Artık yalnızca aboneler izleyebilir"),
  private: t("Hidden. Only you can see it.", "Gizlendi. Yalnızca sen görürsün."),
};

export const setAccess = (ch: Owner, vod: Vod, access: NonNullable<Vod["access"]>) =>
  change(ch, patch(vod.id, { access }), () => api.setVod(ch.id, vod.id, { access }), SAID[access], t("Couldn't change who can watch", "Kimin izleyeceği değiştirilemedi"));

export const renameVod = (ch: Owner, vod: Vod, title: string) =>
  change(ch, patch(vod.id, { title }), () => api.setVod(ch.id, vod.id, { title }), null, t("Couldn't rename the broadcast", "Yayının adı değiştirilemedi"));

export const pinVod = async (ch: Owner, vod: Vod, on: boolean) => {
  await change(ch, patch(vod.id, { pinned: on }), () => api.pinVod(ch.id, vod.id, on), on ? t("Pinned to your channel", "Kanalına sabitlendi") : t("Unpinned", "Sabitleme kaldırıldı"),
    t("Couldn't change the pin", "Sabitleme değiştirilemedi"));
  invalidate(pinRoomKey(ch.id));
};

export const deleteVod = (ch: Owner, vod: Vod) =>
  change(ch, (list) => list.filter((v) => v.id !== vod.id), () => api.deleteVod(ch.id, vod.id), t("Broadcast deleted", "Yayın silindi"), t("Couldn't delete the broadcast", "Yayın silinemedi"));

export async function deleteClip(slug: string, clip: Clip) {
  const without = (list: Clip[]) => list.filter((c) => c.id !== clip.id);
  updateQueryData<Clip[]>(`chclips:${slug}`, without);
  for (const sort of ["date", "view"]) updateQueryData<Page<Clip>>(clipsKey(slug, sort), (p) => ({ ...p, items: without(p.items) }));
  try {
    await api.deleteClip(clip.id);
    toast(t("Clip deleted", "Klip silindi"));
  } catch (e) {
    handleSessionError(e, t("Couldn't delete the clip", "Klip silinemedi"));
    invalidate(`chclips:${slug}`);
    invalidate(`clipPages:${slug}:`);
  }
}
