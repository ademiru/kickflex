import { useMemo, useState } from "react";
import { t } from "../lib/i18n";
import { prefs, usePref, VIEW_DEFAULTS, type RailPart, type RailPlace } from "../state/prefs";
import { toast } from "../state/toasts";
import { IconButton } from "../ui/common";
import { Field, Group, Range } from "../ui/form";
import { Icon, type IconName } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { closePanel } from "./panels";
import { px, Toggle } from "./settingFields";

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

export const RAIL_WIDTH = { min: 196, max: 340 };

/** Follows the hand without storing or drawing the whole app at every pixel. */
function Width() {
  const saved = usePref("sidebarWidth");
  const [held, setHeld] = useState<number | null>(null);
  const label = t("Width", "Genişlik");
  return (
    <Field label={label}>
      <Range label={label} value={held ?? saved} {...RAIL_WIDTH} step={1} format={px}
        onChange={(w) => {
          setHeld(w);
          document.querySelector<HTMLElement>(".app")?.style.setProperty("--sidebar", `${w}px`);
        }}
        onDone={(sidebarWidth) => {
          setHeld(null);
          prefs.set({ sidebarWidth });
        }} />
    </Field>
  );
}

/** What the sidebar holds and how it looks. Order is changed on the sidebar itself, by dragging. */
export function RailEditor() {
  const places = usePref("sidebarPlaces");
  const parts = usePref("sidebarParts");
  const compact = usePref("sidebarCompact");
  const width = usePref("sidebarWidth");
  // Beside the sidebar and level with its button at the foot. It stays put while the width is being
  // dragged, since its own slider would run from the hand, and moves up to the new edge afterwards.
  const anchor = useMemo(() => new DOMRect(0, innerHeight, compact ? 68 : width, 0), [compact, width]);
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
          {!compact && <Width />}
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
