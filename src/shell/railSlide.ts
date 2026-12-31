import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { prefs } from "../state/prefs";

const MS = 200;
const EASE = "cubic-bezier(0.3, 0.1, 0.15, 1)";
/** What the page keeps to its left without a sidebar: the frame's gap. */
const GAP = 8;
const COMPACT = 68;

/**
 * Opens and closes the sidebar as a drawer. The page takes its new size once, at the start, and stands
 * still: nothing on its right side moves. Only its left edge and the sidebar travel, as finished
 * pictures the graphics card shifts by itself, so a full page or a playing video doesn't slow it.
 *
 * Returns whether the sidebar has to be drawn: while closing it is there until it is outside.
 */
export function useRailSlide(open: boolean, compact: boolean, still: boolean): boolean {
  const [kept, setKept] = useState(open);
  const was = useRef({ open, compact, still });
  const running = useRef<{ lead: Animation; clear: () => void } | null>(null);

  useLayoutEffect(() => {
    const before = was.current;
    was.current = { open, compact, still };
    if (open) setKept(true);
    if (before.open === open && before.compact === compact && before.still === still) return;
    // Pressed again on the way: go on from here.
    const lead = running.current?.lead.effect as KeyframeEffect | undefined;
    const at = lead?.target ? new DOMMatrix(getComputedStyle(lead.target).transform).m41 : 0;
    running.current?.clear();

    const body = document.querySelector<HTMLElement>(".app > .body");
    const page = body?.querySelector<HTMLElement>(":scope > .island");
    const wide = prefs.get().sidebarWidth;
    const space = (s: typeof before) => (!s.open ? GAP : s.compact ? COMPACT : wide);
    const now = { open, compact, still };
    const from = space(before) + at - space(now);
    if (!body || !page || !from || still || before.still || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (!open) setKept(false);
      return;
    }

    // With chat on the left it is chat that stands next to the sidebar, and it moves as it is.
    const chat = body.querySelector<HTMLElement>(':scope:is([data-chat-side="left"] *) > .chat:not([data-overlay])');
    let edge = chat;
    if (!edge) {
      edge = document.createElement("div");
      edge.className = "rail-edge";
      edge.style.cssText = `left:${page.offsetLeft}px;top:${page.offsetTop}px;width:${page.offsetWidth}px;height:${page.offsetHeight}px;--shown:${Math.abs(from) + 24}px`;
      body.append(edge);
    }
    body.dataset.sliding = from < 0 ? "out" : "in";
    page.style.setProperty("--slide", `${Math.min(from, 0)}px`);

    const timing: KeyframeAnimationOptions = { duration: MS, easing: EASE, fill: "both" };
    const slide = (el: HTMLElement, x: number, to: number) => el.animate([{ transform: `translateX(${x}px)` }, { transform: `translateX(${to}px)` }], timing);
    const all = [slide(edge, from, 0)];
    // The sidebar's own right side keeps to the edge. Made narrow, it is in its place already.
    const rail = body.querySelector<HTMLElement>(".rail-wrap > .sidebar");
    const width = compact ? COMPACT : wide;
    if (rail && (from < 0 || !open)) all.push(slide(rail, space(now) + from - width, open ? 0 : GAP - width));

    const clear = () => {
      running.current = null;
      all.forEach((a) => a.cancel());
      if (edge !== chat) edge.remove();
      delete body.dataset.sliding;
    };
    running.current = { lead: all[0], clear };
    all[0].onfinish = () => {
      // Out of the page first, or it would be back in its place for a moment.
      if (!open) flushSync(() => setKept(false));
      clear();
    };
  }, [open, compact, still]);

  return open || (kept && !still);
}
