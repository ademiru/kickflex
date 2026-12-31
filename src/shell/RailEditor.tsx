import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { prefs, usePref, VIEW_DEFAULTS, type RailPart, type RailPlace } from "../state/prefs";
import { toast } from "../state/toasts";
import { IconButton } from "../ui/common";
import { Group } from "../ui/form";
import { Icon, type IconName } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { closePanel } from "./panels";
import { Slide, Toggle } from "./settingFields";

/** `short` is written on the large tiles. */
export const PLACES: Record<RailPlace, { icon: IconName; name: string; short: string }> = {
  home: { icon: "home", name: t("Home", "Ana sayfa"), short: t("Home", "Ana sayfa") },
  following: { icon: "heart", name: t("Following", "Takip edilenler"), short: t("Follows", "Takip") },
  categories: { icon: "grid", name: t("Categories", "Kategoriler"), short: t("Browse", "Kategori") },
  clips: { icon: "clip", name: t("Clips", "Klipler"), short: t("Clips", "Klipler") },
  multi: { icon: "multi", name: t("Multi-view", "Çoklu izleme"), short: t("Multi", "Çoklu") },
  recent: { icon: "history", name: t("Recently watched", "Son izlenenler"), short: t("Recent", "Geçmiş") },
  rewards: { icon: "gift", name: t("Rewards", "Ödüller"), short: t("Rewards", "Ödüller") },
};

export const PARTS: Record<RailPart, { icon: IconName; name: string }> = {
  pins: { icon: "pin", name: t("Pinned", "Sabitlenenler") },
  live: { icon: "broadcast", name: t("Live follows", "Canlı takipler") },
  suggested: { icon: "compass", name: t("Suggested", "Önerilenler") },
};

export const RAIL_KEYS = ["sidebarPlaces", "sidebarParts", "sidebarHidden", "sidebarFolded", "sidebarSlim", "sidebarViewers", "sidebarFind", "sidebarSpotlight", "sidebarPreviews", "sidebarCompact", "sidebarWidth"] as const;

export function setShown(id: RailPlace | RailPart, on: boolean) {
  const rest = prefs.get().sidebarHidden.filter((x) => x !== id);
  prefs.set({ sidebarHidden: on ? rest : [...rest, id] });
}

function reset() {
  const pick = (from: Pick<ReturnType<typeof prefs.get>, (typeof RAIL_KEYS)[number]>) => Object.fromEntries(RAIL_KEYS.map((k) => [k, from[k]]));
  const before = pick(prefs.get());
  prefs.set(pick(VIEW_DEFAULTS));
  toast(t("Sidebar: back to defaults", "Kenar çubuğu: varsayılana döndü"), { label: t("Undo", "Geri al"), run: () => prefs.set(before) }, 8000);
}

function Chips<T extends RailPlace | RailPart>({ ids, all }: { ids: readonly T[]; all: Record<T, { icon: IconName; name: string }> }) {
  const hidden = usePref("sidebarHidden");
  return (
    <div className="rail-chips">
      {ids.map((id) => {
        const on = !hidden.includes(id);
        return (
          <button key={id} type="button" aria-pressed={on} onClick={() => setShown(id, !on)}>
            <Icon name={all[id].icon} size={16} /><span>{all[id].name}</span><Icon name={on ? "check" : "plus"} size={13} />
          </button>
        );
      })}
    </div>
  );
}

/** What the sidebar holds and how it looks. Order is changed on the sidebar itself, by dragging. */
export function RailEditor({ anchor }: { anchor: HTMLElement }) {
  const places = usePref("sidebarPlaces");
  const parts = usePref("sidebarParts");
  const compact = useStore(prefs, (s) => s.sidebarCompact);
  return (
    <Popover anchor={anchor} onClose={closePanel} side="left" className="rail-editor" label={t("Arrange the sidebar", "Kenar çubuğunu düzenle")}>
      <header className="panel-head">
        <h2>{t("Sidebar", "Kenar çubuğu")}</h2>
        <button type="button" className="link" onClick={reset}>{t("Reset", "Sıfırla")}</button>
        <IconButton variant="glyph" icon="close" tip={t("Close", "Kapat")} tipKey="Esc" onClick={closePanel} />
      </header>
      <div className="rail-editor-body">
        <p>{t("Drag tiles, pinned channels and headings on the sidebar to move them. The first two pages are large.", "Kutuları, sabitlediğin kanalları ve başlıkları kenar çubuğunda sürükleyip yerini değiştir. İlk iki sayfa büyük durur.")}</p>
        <Group title={t("Pages", "Sayfalar")}><Chips ids={places} all={PLACES} /></Group>
        <Group title={t("Lists", "Listeler")}><Chips ids={parts} all={PARTS} /></Group>
        <Group title={t("Look", "Görünüm")}>
          <Toggle k="sidebarCompact" label={t("Compact view", "Dar görünüm")} />
          {!compact && <Slide k="sidebarWidth" label={t("Width", "Genişlik")} min={196} max={340} />}
          <Toggle k="sidebarSlim" label={t("Tight rows", "Sıkı satırlar")} />
          {!compact && <>
            <Toggle k="sidebarViewers" label={t("Viewer counts", "İzleyici sayıları")} />
            <Toggle k="sidebarSpotlight" label={t("Busiest follow as a picture", "En çok izlenen resimli")} />
            <Toggle k="sidebarFind" label={t("Channel search", "Kanal arama")} />
          </>}
          <Toggle k="sidebarPreviews" label={t("Preview on hover", "Üzerine gelince önizleme")} />
        </Group>
      </div>
    </Popover>
  );
}
