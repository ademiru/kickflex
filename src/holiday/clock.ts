/**
 * One slow clock for everything that moves by itself. All of it is drawn in the same go, so the
 * page is composed once for it, and not at every refresh of a fast screen.
 */
const EVERY = 1000 / 24;
const beats = new Set<(seconds: number) => void>();
let timer = 0;
let last = 0;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

function tick() {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  for (const beat of beats) beat(dt);
}

function run() {
  const on = beats.size > 0 && !document.hidden && !calm.matches;
  if (on === !!timer) return;
  window.clearInterval(timer);
  last = performance.now();
  timer = on ? window.setInterval(tick, EVERY) : 0;
}
document.addEventListener("visibilitychange", run);
calm.addEventListener("change", run);

/** Calls back with the seconds passed since the last time, while the app can be seen. */
export function onBeat(beat: (seconds: number) => void) {
  beats.add(beat);
  run();
  return () => {
    beats.delete(beat);
    run();
  };
}
