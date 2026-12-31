import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { t } from "../lib/i18n";
import { createStore, useStore } from "../lib/store";
import { Avatar } from "./common";
import { GlassLens } from "./Glass";
import { Icon, type IconName } from "./Icon";

export type MenuItem =
  | ({
      label: string; icon?: IconName; checked?: boolean; hint?: string; disabled?: boolean; danger?: boolean;
      /** Neighbours of one kind share a row: `tile` is an icon over its name, `chip` a few letters. */
      tile?: boolean; chip?: string;
      back?: boolean;
    } & ({ onSelect: () => void } | { submenu: MenuItem[] }))
  | { sep: true }
  | { header: string }
  /** Whom or what the menu is about. */
  | { title: string; about?: string; avatar?: string | null; color?: string };

type MenuPage = {
  anchor: HTMLElement;
  items: MenuItem[];
  align: "start" | "end";
  side: "bottom" | "top";
  point?: { x: number; y: number };
  parent?: MenuPage;
};
type MenuState = { open: MenuPage | null };

const menu = createStore<MenuState>({ open: null });

/** Opens a menu under (or above) `anchor`. Clicking the same anchor again closes it. */
export function openMenu(
  anchor: HTMLElement,
  items: MenuItem[],
  opts: Partial<Pick<MenuPage, "align" | "side" | "point">> = {},
) {
  const cur = menu.get().open;
  if (cur?.anchor === anchor && !opts.point) {
    closeMenu();
    return;
  }
  cur?.anchor.removeAttribute("aria-expanded");
  anchor.setAttribute("aria-expanded", "true");
  menu.set({ open: { anchor, items, point: opts.point, align: opts.align ?? "start", side: opts.side ?? "bottom" } });
}

export function closeMenu() {
  menu.get().open?.anchor.removeAttribute("aria-expanded");
  menu.set({ open: null });
}

const rowOf = (i: MenuItem | undefined) => (i && "label" in i ? (i.tile ? "tile" : i.chip ? "chip" : null) : null);
const selectable = (i: MenuItem): i is Extract<MenuItem, { label: string }> => "label" in i && !i.disabled;

export function MenuHost() {
  const open = useStore(menu, (s) => s.open);
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; origin: string } | null>(null);
  const [active, setActive] = useState(-1);

  useLayoutEffect(() => {
    setActive(open?.items.findIndex(selectable) ?? -1);
    const el = ref.current;
    if (!open || !el) {
      setPos(null);
      return;
    }
    el.scrollTop = 0;
    const r = open.point ? new DOMRect(open.point.x, open.point.y) : open.anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const gap = 6;
    let y = open.side === "top" ? r.top - h - gap : r.bottom + gap;
    if (open.side === "bottom" && y + h > window.innerHeight - 8) y = r.top - h - gap;
    if (open.side === "top" && y < 8) y = r.bottom + gap;
    if (open.point) y = Math.min(Math.max(8, r.top), window.innerHeight - h - 8);
    let x = open.align === "end" ? r.right - w : r.left;
    x = Math.round(Math.min(Math.max(8, x), window.innerWidth - w - 8));
    y = Math.round(Math.max(8, y));
    // It grows out of what was pressed.
    setPos({ x, y, origin: `${Math.max(0, Math.min(w, (open.point ? r.left : r.left + r.width / 2) - x))}px ${Math.max(0, Math.min(h, r.top - y))}px` });
  }, [open]);

  // Hidden until it is placed, and a hidden menu cannot take the focus its keys need.
  useLayoutEffect(() => {
    if (pos) ref.current?.focus({ preventScroll: true });
  }, [pos]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target instanceof Node ? e.target : null;
      if (t && (ref.current?.contains(t) || open.anchor.contains(t))) return;
      closeMenu();
    };
    const close = () => closeMenu();
    // Chat scrolls by itself with every message; only a list that carries the anchor away matters.
    const scrolled = (e: Event) => {
      if (!open.anchor.isConnected || (!open.point && e.target instanceof Node && e.target.contains(open.anchor))) closeMenu();
    };
    document.addEventListener("pointerdown", down, true);
    window.addEventListener("resize", close);
    document.addEventListener("scroll", scrolled, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", scrolled, true);
    };
  }, [open]);

  if (!open) return null;
  const items = open.items;

  const choose = (item: MenuItem) => {
    if (!selectable(item)) return;
    if (open.point && !open.anchor.isConnected) return closeMenu();
    if ("submenu" in item) {
      const [first] = item.submenu;
      const named = "header" in first;
      const back: MenuItem = { label: named ? first.header : item.label, back: true, onSelect: () => {
        open.anchor.setAttribute("aria-expanded", "true");
        menu.set({ open });
      } };
      menu.set({ open: { ...open, parent: open, items: [back, ...item.submenu.slice(named ? 1 : 0)] } });
    } else {
      closeMenu();
      open.anchor.focus({ preventScroll: true });
      item.onSelect();
    }
  };
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    const row = rowOf(items[active]);
    if (row && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      const step = e.key === "ArrowLeft" ? -1 : 1;
      let i = active + step;
      while (rowOf(items[i]) === row && !selectable(items[i])) i += step;
      if (rowOf(items[i]) === row) {
        e.preventDefault();
        setActive(i);
        return;
      }
      if (step > 0) return;
    }
    if (e.key === "Tab" || e.key === "Escape" || e.key === "ArrowLeft") {
      if (e.key !== "Tab") e.preventDefault();
      if (open.parent && e.key !== "Tab") menu.set({ open: open.parent });
      else {
        closeMenu();
        open.anchor.focus({ preventScroll: true });
      }
      return;
    }
    if (["Home", "End", "ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      const dir = e.key === "ArrowDown" || e.key === "Home" ? 1 : -1;
      let i = e.key === "Home" ? -1 : e.key === "End" ? 0 : active;
      for (let n = 0; n < items.length; n++) {
        i = (i + dir + items.length) % items.length;
        if (!selectable(items[i])) continue;
        // Up and down leave a row as a whole.
        if (row && (e.key === "ArrowDown" || e.key === "ArrowUp") && rowOf(items[i]) === row && items.slice(Math.min(i, active), Math.max(i, active)).every((x) => rowOf(x) === row)) continue;
        setActive(i);
        document.getElementById(`${id}-${i}`)?.scrollIntoView({ block: "nearest" });
        break;
      }
      return;
    }
    if (active >= 0 && (e.key === "Enter" || e.key === " " || e.key === "ArrowRight")) {
      e.preventDefault();
      if (!e.repeat && (e.key !== "ArrowRight" || "submenu" in items[active])) choose(items[active]);
    }
  };

  const button = (item: Extract<MenuItem, { label: string }>, i: number) => (
    <button
      key={i}
      type="button"
      role={item.checked !== undefined ? "menuitemradio" : "menuitem"}
      id={`${id}-${i}`}
      tabIndex={-1}
      aria-haspopup={"submenu" in item ? "menu" : undefined}
      aria-label={item.back ? t(`Back: ${item.label}`, `Geri: ${item.label}`) : item.chip ? item.label : undefined}
      data-danger={item.danger ? "" : undefined}
      data-back={item.back ? "" : undefined}
      aria-checked={item.checked}
      className={item.tile ? "menu-tile" : item.chip ? "menu-chip" : "menu-item"}
      data-active={i === active ? "" : undefined}
      disabled={item.disabled}
      onPointerMove={() => { if (!item.disabled && active !== i) setActive(i); }}
      onClick={() => choose(item)}
    >
      {item.chip ?? (
        <>
          {item.back ? <Icon name="back" size={15} /> : item.icon && <Icon name={item.icon} size={item.tile ? 18 : 16} />}
          <span className="menu-label">{item.label}</span>
          {item.hint && <span className="menu-hint">{item.hint}</span>}
          {item.checked && <Icon name="check" size={15} />}
          {"submenu" in item && !item.tile && <Icon name="chevronRight" size={12} />}
        </>
      )}
    </button>
  );

  return (
    <div
      ref={ref}
      className="menu glass"
      role="menu"
      aria-label={items.map((item) => ("title" in item ? item.title : "header" in item ? item.header : null)).find(Boolean) ?? t("Actions", "İşlemler")}
      aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
      tabIndex={-1}
      onKeyDown={onKey}
      style={pos ? { left: pos.x, top: pos.y, transformOrigin: pos.origin } : { visibility: "hidden" }}
      data-shown={pos ? "" : undefined}
      data-context={open.point ? "" : undefined}
    >
      {items.map((item, i) => {
        if ("sep" in item) return <div key={i} className="menu-sep" role="separator" />;
        if ("header" in item) return <div key={i} className="menu-header">{item.header}</div>;
        if ("title" in item) {
          return (
            <div key={i} className="menu-title">
              {item.avatar !== undefined && <Avatar src={item.avatar} name={item.title} size={34} />}
              <div><b style={item.color ? { color: item.color } : undefined}>{item.title}</b>{item.about && <span>{item.about}</span>}</div>
            </div>
          );
        }
        const row = rowOf(item);
        if (!row) return button(item, i);
        if (rowOf(items[i - 1]) === row) return null;
        const rest = items.slice(i).findIndex((x) => rowOf(x) !== row);
        const members = items.slice(i, rest < 0 ? undefined : i + rest) as Extract<MenuItem, { label: string }>[];
        return <div key={i} role="group" className={`menu-${row}s`}>{members.map((x, n) => button(x, i + n))}</div>;
      })}
      <GlassLens />
    </div>
  );
}
