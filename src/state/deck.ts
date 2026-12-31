import { createStore } from "../lib/store";
import * as layout from "./deckLayout";
import type { Deck, PanelId } from "./deckLayout";
import { prefs, usePref } from "./prefs";

export const useDeck = () => usePref("deck");
/** Set by a change the panels should slide into; pulling an edge follows the pointer instead. */
export const slide = { due: false };
export const setDeck = (deck: Deck | null) => {
  if (!deck) return;
  slide.due = true;
  prefs.set({ deck });
};
export const sizeDeck = (deck: Deck) => prefs.set({ deck });
export const change = (fn: (deck: Deck) => Deck | null) => setDeck(fn(prefs.get().deck));
export const togglePanel = (id: PanelId) => change((d) => (layout.has(d, id) ? layout.remove(d, id) : layout.add(d, id)));

export type Held = { id: PanelId; /** Where it stood when it was taken up, in pixels of the deck. */ box: { x: number; y: number; w: number; h: number }; /** Held at this point of it. */ at: { x: number; y: number }; scale: number };
/** The panel in the hand, and how the deck would stand if it were let go now. */
export const carry = createStore<{ held: Held | null; draft: Deck | null }>({ held: null, draft: null });

const START_PX = 6;
/** A large panel is made small enough to see where it is going. */
const smallness = (w: number, h: number) => Math.max(0.4, Math.min(0.94, 400 / w, 360 / h));

/** Carries a panel by its handle. A press that never moves stays a click. */
export function startCarry(e: React.PointerEvent<HTMLElement>, id: PanelId) {
  const panel = e.currentTarget.closest<HTMLElement>("[data-panel]");
  const area = panel?.parentElement;
  if (e.button !== 0 || !e.isPrimary || !panel || !area || carry.get().held) return;
  const { pointerId, clientX, clientY } = e;
  const deck = prefs.get().deck;
  let spot: layout.Spot | null = null;
  let moving = false;
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    const [dx, dy] = [ev.clientX - clientX, ev.clientY - clientY];
    if (!moving) {
      if (Math.hypot(dx, dy) < START_PX) return;
      moving = true;
      const r = panel.getBoundingClientRect();
      const box = { x: panel.offsetLeft, y: panel.offsetTop, w: panel.offsetWidth, h: panel.offsetHeight };
      document.documentElement.dataset.carrying = "";
      carry.set({ held: { id, box, at: { x: clientX - r.left, y: clientY - r.top }, scale: smallness(box.w, box.h) } });
    }
    panel.style.translate = `${dx}px ${dy}px`;
    const r = area.getBoundingClientRect();
    const over = layout.spotAt(deck, id, ((ev.clientX - r.left) / r.width) * 100, ((ev.clientY - r.top) / r.height) * 100, spot);
    if (over === spot || (over && over.at === spot?.at && over.side === spot.side)) return;
    spot = over;
    slide.due = true;
    carry.set({ draft: layout.put(deck, id, spot) });
  };
  const end = (drop: boolean) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("blur", cancel);
    window.removeEventListener("keydown", key, true);
    if (!moving) return;
    delete document.documentElement.dataset.carrying;
    // The click that ends a drag must not open the handle's menu.
    const swallow = (ev: Event) => ev.stopPropagation();
    window.addEventListener("click", swallow, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener("click", swallow, true));
    slide.due = true;
    if (drop) prefs.set({ deck: layout.put(deck, id, spot) });
    carry.set({ held: null, draft: null });
  };
  const up = (ev: PointerEvent) => { if (ev.pointerId === pointerId) end(true); };
  const cancel = () => end(false);
  const key = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape" || !moving) return;
    ev.preventDefault();
    ev.stopPropagation();
    end(false);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("blur", cancel);
  window.addEventListener("keydown", key, true);
}
