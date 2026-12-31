import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { boxAt, moved, type Box } from "../lib/arrange";

const START_PX = 6;
/** Runs a little past its place and settles, like a brick clicking in. */
const SNAP = "cubic-bezier(0.3, 1.28, 0.5, 1)";
const TIMING = { duration: 280, easing: SNAP };

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const boxOf = (el: HTMLElement): Box => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
const shiftOf = (el: HTMLElement) => {
  const [x = 0, y = 0] = getComputedStyle(el).translate.split(" ").map((v) => parseFloat(v) || 0);
  return { x, y };
};
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

type Grip = { id: string; el: HTMLElement; x: number; y: number; /** Where in the piece it is held, 0 to 1. */ fx: number; fy: number; passed: string | null };

/**
 * Pieces carried by the pointer: the held one stays in the hand while the others slide out of its
 * way, and letting go snaps it in. The box needs `position` and holds one `data-piece` per id.
 */
export function useArrange(order: readonly string[], commit: (next: string[]) => void, { axis, auto = true, onStart }: {
  /** Carries along one line only. */
  axis?: "x" | "y";
  /** Slides the others too when a piece is added or taken away. */
  auto?: boolean;
  onStart?: () => void;
} = {}) {
  const box = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<readonly string[] | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const shown = draft ?? order;
  const key = shown.join("|");

  const grip = useRef<Grip | null>(null);
  const last = useRef(new Map<string, Box>());
  const run = useRef(new Map<HTMLElement, Animation[]>());
  const armed = useRef(false);
  const end = useRef<(() => void) | undefined>(undefined);
  const now = useRef({ shown, commit });
  now.current = { shown, commit };

  const pieces = () => [...box.current!.querySelectorAll<HTMLElement>("[data-piece]")];
  const measure = () => {
    // Its last notice may come just after the panel has gone.
    if (!box.current) return;
    last.current = new Map(pieces().map((el) => [el.dataset.piece!, boxOf(el)]));
  };

  /** Puts the held piece under the pointer, wherever its own place now is. */
  const carry = () => {
    const g = grip.current;
    const area = box.current;
    if (!g || !area) return null;
    const { x, y, w, h } = boxOf(g.el);
    const r = area.getBoundingClientRect();
    const left = clamp(g.x - r.left - area.clientLeft + area.scrollLeft - g.fx * w, axis ? 0 : -8, area.scrollWidth - w + (axis ? 0 : 8));
    const top = clamp(g.y - r.top - area.clientTop + area.scrollTop - g.fy * h, axis ? 0 : -8, area.scrollHeight - h + (axis ? 0 : 8));
    const at = { x: axis === "y" ? x : left, y: axis === "x" ? y : top };
    g.el.style.translate = `${at.x - x}px ${at.y - y}px`;
    return { x: at.x + w / 2, y: at.y + h / 2 };
  };

  useLayoutEffect(() => {
    const els = pieces();
    const before = last.current;
    const animate = (auto || armed.current) && before.size > 0 && !still();
    // What is on screen this moment, a slide under way included.
    const from = els.map((el) => ({ shift: shiftOf(el), w: run.current.has(el) ? el.offsetWidth : before.get(el.dataset.piece!)?.w }));
    for (const list of run.current.values()) for (const a of list) a.cancel();
    run.current.clear();
    for (const el of els) if (el !== grip.current?.el) el.style.translate = "";
    measure();
    const play = (el: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions = TIMING) => {
      const a = el.animate(frames, timing);
      run.current.set(el, [...(run.current.get(el) ?? []), a]);
      a.onfinish = () => {
        const rest = (run.current.get(el) ?? []).filter((x) => x !== a);
        if (rest.length) run.current.set(el, rest);
        else run.current.delete(el);
      };
    };
    if (animate) els.forEach((el, i) => {
      const id = el.dataset.piece!;
      const was = before.get(id);
      const is = last.current.get(id)!;
      if (!was) {
        if (auto) play(el, [{ opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1 }], { duration: 200, easing: "ease-out" });
        return;
      }
      const dx = was.x + from[i].shift.x - is.x;
      const dy = was.y + from[i].shift.y - is.y;
      if (id !== held && Math.hypot(dx, dy) > 0.5) play(el, [{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }]);
      const w = from[i].w ?? is.w;
      if (Math.abs(w - is.w) > 1) play(el, [{ width: `${w}px` }, { width: `${is.w}px` }], { duration: 180, easing: "ease-out" });
    });
    carry();
    if (!held) armed.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, held]);

  // A resized window or panel moves the places without anything to slide.
  useEffect(() => {
    const area = box.current;
    if (!area) return;
    const ro = new ResizeObserver(() => { if (!run.current.size && !grip.current) measure(); });
    ro.observe(area);
    return () => {
      ro.disconnect();
      end.current?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const grab = (id: string) => (e: ReactPointerEvent<HTMLElement>) => {
    const el = e.currentTarget.closest<HTMLElement>("[data-piece]");
    if (e.button !== 0 || !e.isPrimary || !el || now.current.shown.length < 2) return;
    end.current?.();
    const { pointerId, clientX, clientY } = e;
    const r = el.getBoundingClientRect();
    const start = now.current.shown;
    let next = start;

    const track = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (!grip.current) {
        const far = axis === "x" ? Math.abs(ev.clientX - clientX) : axis === "y" ? Math.abs(ev.clientY - clientY) : Math.hypot(ev.clientX - clientX, ev.clientY - clientY);
        if (far < START_PX) return;
        measure();
        armed.current = true;
        grip.current = { id, el, x: ev.clientX, y: ev.clientY, fx: (clientX - r.left) / r.width, fy: (clientY - r.top) / r.height, passed: null };
        document.documentElement.dataset.carrying = "";
        onStart?.();
        setHeld(id);
        return;
      }
      const g = grip.current;
      g.x = ev.clientX;
      g.y = ev.clientY;
      const middle = carry();
      if (!middle) return;
      const others = pieces().filter((p) => p !== el);
      const hit = others[boxAt(others.map(boxOf), middle.x, middle.y)]?.dataset.piece ?? null;
      // Pieces of different sizes could trade places forever; one passed must be left first.
      if (hit === g.passed) return;
      g.passed = hit;
      if (!hit) return;
      next = moved(next, next.indexOf(id), next.indexOf(hit));
      setDraft(next);
    };
    const stop = (keep: boolean) => {
      window.removeEventListener("pointermove", track);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", escape, true);
      end.current = undefined;
      if (!grip.current) return;
      grip.current = null;
      delete document.documentElement.dataset.carrying;
      // Letting go is not a click.
      const kill = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      window.addEventListener("click", kill, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", kill, true), 0);
      if (keep && next !== start) now.current.commit([...next]);
      setDraft(null);
      setHeld(null);
    };
    const drop = (ev: PointerEvent) => { if (ev.pointerId === pointerId) stop(true); };
    const cancel = () => stop(false);
    const escape = (ev: globalThis.KeyboardEvent) => {
      if (ev.key !== "Escape" || !grip.current) return;
      ev.preventDefault();
      ev.stopPropagation();
      stop(false);
    };
    end.current = cancel;
    window.addEventListener("pointermove", track);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", escape, true);
  };

  /** Shift with an arrow does the same from the keyboard. */
  const nudge = (id: string) => (e: KeyboardEvent<HTMLElement>) => {
    const step = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
    if (!step || !e.shiftKey || e.altKey || e.ctrlKey) return;
    e.preventDefault();
    const at = shown.indexOf(id);
    if (at + step < 0 || at + step >= shown.length) return;
    measure();
    armed.current = true;
    commit(moved(shown, at, at + step));
  };

  return {
    box,
    shown,
    held,
    /** On the piece itself. */
    piece: (id: string) => ({ "data-piece": id, "data-held": held === id ? "" : undefined }),
    /** On what it is held by: the piece, or a handle inside it. */
    handle: (id: string) => ({
      onPointerDown: grab(id),
      onKeyDown: nudge(id),
      onDragStart: (e: { preventDefault: () => void }) => e.preventDefault(),
      "aria-keyshortcuts": axis === "y" ? "Shift+ArrowUp Shift+ArrowDown" : "Shift+ArrowLeft Shift+ArrowRight",
    }),
  };
}
