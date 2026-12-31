import { createStore } from "../lib/store";
import { prefs } from "../state/prefs";

export type SettingsTab = "view" | "player" | "theater" | "chat" | "messages" | "moderation" | "filters" | "app";
export type Panel =
  /** Without a tab: the list of sections. */
  | { type: "settings"; tab: SettingsTab | null; anchor: DOMRect }
  | { type: "moments"; anchor: DOMRect }
  | { type: "grabs"; anchor: DOMRect }
  | { type: "recorder"; anchor: DOMRect }
  | { type: "player"; anchor: DOMRect }
  | { type: "playerLook"; anchor: DOMRect }
  /** Stands beside the sidebar, which draws it itself. */
  | { type: "sidebar" }
  | { type: "user"; username: string; slug: string; anchor: DOMRect };

/** At most one floating panel is open. */
export const panels = createStore({ open: null as Panel | null });

export const closePanel = () => panels.set({ open: null });

export function openSettings(el: HTMLElement, tab: SettingsTab | null) {
  if (panels.get().open?.type === "settings") closePanel();
  else panels.set({ open: { type: "settings", tab, anchor: el.getBoundingClientRect() } });
}

/** From somewhere without a button of its own: under the top bar, where the settings button is. */
export const showSettings = (tab: SettingsTab) =>
  panels.set({ open: { type: "settings", tab, anchor: new DOMRect(innerWidth - 14, (document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0) - 4, 0, 0) } });

export function openPlayerPanel(el: HTMLElement) {
  if (panels.get().open?.type === "player") closePanel();
  else panels.set({ open: { type: "player", anchor: el.getBoundingClientRect() } });
}

export function openPlayerLook(el: HTMLElement) {
  if (panels.get().open?.type === "playerLook") closePanel();
  else panels.set({ open: { type: "playerLook", anchor: el.getBoundingClientRect() } });
}

export function editSidebar() {
  if (panels.get().open?.type === "sidebar") return closePanel();
  prefs.set({ sidebarOpen: true });
  panels.set({ open: { type: "sidebar" } });
}

export function openMoments(el: HTMLElement) {
  if (panels.get().open?.type === "moments") closePanel();
  else panels.set({ open: { type: "moments", anchor: el.getBoundingClientRect() } });
}

export function openRecorder(el: HTMLElement) {
  if (panels.get().open?.type === "recorder") closePanel();
  else panels.set({ open: { type: "recorder", anchor: el.getBoundingClientRect() } });
}

export function openGrabs(el: HTMLElement) {
  if (panels.get().open?.type === "grabs") closePanel();
  else panels.set({ open: { type: "grabs", anchor: el.getBoundingClientRect() } });
}

export const openUser = (el: HTMLElement, username: string, slug: string) =>
  panels.set({ open: { type: "user", username, slug, anchor: el.getBoundingClientRect() } });
