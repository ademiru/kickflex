import { inRed, wordmark } from "../shell/brand";
import { prefs } from "../state/prefs";
import { SEASON } from "./season";

const OUT_MS = 620;

/** The opening: KICK and FLEX come from both sides, meet as the logo, and give way to the app. It never waits for anything. */
export function hello() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const svg = prefs.get().theme === "noel" && SEASON ? inRed(wordmark) : wordmark;
  const box = document.createElement("div");
  box.className = "hello";
  box.setAttribute("aria-hidden", "true");
  box.innerHTML = svg + svg;
  // White and its shade are KICK, the rest is FLEX.
  const [kick, flex] = box.children;
  [kick, flex].forEach((half, i) => half.querySelectorAll("path").forEach((p) => {
    if (/#fff|#a9bdd0/.test(p.getAttribute("fill") ?? "") === (i === 1)) p.remove();
  }));
  document.body.append(box);
  document.documentElement.dataset.hello = "";
  setTimeout(() => { box.dataset.out = ""; }, OUT_MS);
  setTimeout(() => { box.remove(); delete document.documentElement.dataset.hello; }, OUT_MS + 700);
}
