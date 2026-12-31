import { useEffect, type RefObject } from "react";
import { onBeat } from "./clock";

/** How often a picture's lights and smoke change; pixel art moves in steps. */
const STEP = 0.24;
const CYCLES = [3.2, 4.1, 5];
const OFFSETS = [0, 1.3, 2.7];

/** Lets the lights of a picture blink and its smoke rise, touching only what changes. */
export function useLights(root: RefObject<Element | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const lights = CYCLES.map((_, i) => [...el.querySelectorAll<SVGElement>(`.ny-blink-${i + 1}`)]);
    const smoke = [...el.querySelectorAll<SVGElement>(".ny-smoke")];
    const dark = [false, false, false];
    let seen = true;
    let at = 0;
    let due = 0;
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    io.observe(el);
    const off = onBeat((dt) => {
      at += dt;
      if (!seen || at < due) return;
      due = at + STEP;
      CYCLES.forEach((cycle, i) => {
        const part = ((at + OFFSETS[i]) % cycle) / cycle;
        const now = part > 0.62 && part < 0.92;
        if (now === dark[i]) return;
        dark[i] = now;
        for (const light of lights[i]) light.style.opacity = now ? "0.4" : "";
      });
      smoke.forEach((puff, i) => {
        const part = ((at + i * 1.7) % 5.1) / 5.1;
        puff.style.opacity = String(part < 0.15 ? part * 4.3 : 0.65 * (1 - part));
        puff.style.transform = `translate(${Math.round(part * 9)}px, ${Math.round(part * -12)}px)`;
      });
    });
    return () => {
      off();
      io.disconnect();
    };
  }, [root]);
}
