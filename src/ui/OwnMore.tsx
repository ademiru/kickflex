import { useCallback, useRef, useState } from "react";
import { api } from "../api/commands";
import type { Channel, Clip, PinRoom, Vod } from "../api/types";
import { fmtDate } from "../lib/format";
import { t } from "../lib/i18n";
import { graceText } from "../lib/pinGrace";
import { useQuery } from "../lib/query";
import { copyText, kickUrl } from "../state/actions";
import { download, downloadClip } from "../state/grabs";
import { deleteClip, deleteVod, pinRoomKey, pinVod, renameVod, setAccess } from "../state/ownVideos";
import { Button } from "./common";
import type { MenuItem } from "./Menu";
import { Popover } from "./Popover";

export const ACCESS: Record<NonNullable<Vod["access"]>, string> = {
  public: t("Everyone", "Herkes"),
  subscribers: t("Subscribers only", "Yalnız aboneler"),
  private: t("Only me", "Yalnız ben"),
};

/** Asked on a second page of the menu: one press too many must not delete anything. */
const sure = (name: string, icon: "trash" | "pin", ask: string, about: string, run: () => void): MenuItem => ({
  label: name, icon, danger: icon === "trash", submenu: [{ header: ask }, { title: about }, { label: name, icon, danger: true, onSelect: run }],
});

function Rename({ vod, anchor, onSave, onClose }: { vod: Vod; anchor: HTMLElement; onSave: (title: string) => void; onClose: () => void }) {
  const [title, setTitle] = useState(vod.title);
  const ready = title.trim() && title.trim() !== vod.title;
  return (
    <Popover anchor={anchor} onClose={onClose} side="bottom" align="end" className="own-rename" label={t("Rename", "Adını değiştir")}>
      <form onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        onSave(title.trim());
        onClose();
      }}>
        <input autoFocus value={title} maxLength={100} aria-label={t("Title", "Başlık")} autoComplete="off" onFocus={(e) => e.currentTarget.select()} onChange={(e) => setTitle(e.target.value)} />
        <Button type="submit" variant="primary" disabled={!ready}>{t("Save", "Kaydet")}</Button>
      </form>
    </Popover>
  );
}

/** Everything the channel's owner can do with a finished broadcast, and the box its new name is written in. */
export function useVodMenu(ch: Channel, vod: Vod, onWatch?: () => void) {
  const room = useQuery<PinRoom>(pinRoomKey(ch.id), () => api.pinRoom(ch.id), 5 * 60_000).data;
  const anchor = useRef<HTMLElement>(null);
  const [renaming, setRenaming] = useState(false);
  const close = useCallback(() => setRenaming(false), []);
  const access = vod.access ?? "public";
  const items = (from: HTMLElement): MenuItem[] => {
    anchor.current = from;
    const grace = graceText(room, vod);
    const unpin = () => void pinVod(ch, vod, false);
    const full = !vod.pinned && room?.left === 0;
    return [
      ...(onWatch ? [{ label: t("Watch", "İzle"), icon: "play" as const, onSelect: onWatch }, { sep: true as const }] : []),
      { header: t("Who can watch", "Kimler izleyebilir") },
      ...(["public", "subscribers", "private"] as const).filter((a) => a !== "subscribers" || ch.subscriptions || access === a)
        .map((a) => ({ label: ACCESS[a], icon: ({ public: "eye", subscribers: "star", private: "eyeOff" } as const)[a], checked: access === a, onSelect: () => { if (a !== access) void setAccess(ch, vod, a); } })),
      { sep: true },
      { label: t("Rename", "Adını değiştir"), icon: "pencil", onSelect: () => setRenaming(true) },
      ...(room?.most === 0 && !vod.pinned ? [] : [!vod.pinned ? { label: t("Pin to my channel", "Kanalıma sabitle"), icon: "pin" as const, disabled: full, hint: full ? t("full", "dolu") : undefined, onSelect: () => void pinVod(ch, vod, true) }
        : grace && "hours" in grace ? sure(t("Unpin", "Sabitlemeyi kaldır"), "pin", t("Unpin it?", "Sabitleme kalksın mı?"), t(`Kick deletes it within ${grace.hours} h`, `Kick ${grace.hours} saat içinde siler`), unpin)
        : { label: t("Unpin", "Sabitlemeyi kaldır"), icon: "pin" as const, hint: grace && "until" in grace ? t(`stays until ${fmtDate(vod.expiresAt!)}`, `${fmtDate(vod.expiresAt!)} tarihine dek kalır`) : undefined, onSelect: unpin }]),
      { label: t("Download", "İndir"), icon: "download", onSelect: () => download({ kind: "vod", channel: ch, vod }) },
      { label: t("Copy link", "Bağlantıyı kopyala"), icon: "link", onSelect: () => void copyText(kickUrl(`${ch.slug}/videos/${vod.id}`)) },
      { sep: true },
      sure(t("Delete", "Sil"), "trash", t("Delete this broadcast?", "Bu yayın silinsin mi?"), t("It can't be brought back", "Geri getirilemez"), () => void deleteVod(ch, vod)),
    ];
  };
  const box = renaming && anchor.current && <Rename vod={vod} anchor={anchor.current} onSave={(title) => void renameVod(ch, vod, title)} onClose={close} />;
  return { items, box };
}

export const clipMenu = (slug: string, clip: Clip, onWatch?: () => void): MenuItem[] => [
  ...(onWatch ? [{ label: t("Watch", "İzle"), icon: "play" as const, onSelect: onWatch }] : []),
  { label: t("Download", "İndir"), icon: "download", onSelect: () => downloadClip(clip) },
  { label: t("Copy link", "Bağlantıyı kopyala"), icon: "link", onSelect: () => void copyText(kickUrl(`${slug}/clips/${clip.id}`)) },
  { sep: true },
  sure(t("Delete", "Sil"), "trash", t("Delete this clip?", "Bu klip silinsin mi?"), t("It can't be brought back", "Geri getirilemez"), () => void deleteClip(slug, clip)),
];
