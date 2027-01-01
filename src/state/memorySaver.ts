import { invoke } from "@tauri-apps/api/core";
import { sweep } from "../lib/query";

const AFTER_MS = 5_000;

/** Out of sight for a while, the app gives back what it only keeps to be quick. */
export function initMemorySaver(): () => void {
  let timer: number | undefined;
  let on = false;
  const set = (next: boolean) => {
    if (on === next) return;
    on = next;
    if (on) sweep();
    invoke("memory_saver", { on }).catch(() => {});
  };
  const look = () => {
    window.clearTimeout(timer);
    if (document.hidden || !document.hasFocus()) timer = window.setTimeout(set, AFTER_MS, true);
    else set(false);
  };
  document.addEventListener("visibilitychange", look);
  window.addEventListener("blur", look);
  window.addEventListener("focus", look);
  look();
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("blur", look);
    window.removeEventListener("focus", look);
    document.removeEventListener("visibilitychange", look);
  };
}
