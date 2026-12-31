import { t } from "../lib/i18n";
import { SEASON } from "../lib/season";
import type { Prefs } from "./prefs";

export type Theme = Prefs["theme"];

const ALL: readonly (readonly [Theme, en: string, tr: string])[] = [["kick", "Kick", "Kick"], ["oled", "OLED", "OLED"], ["rust", "Rust", "Pas"], ["noel", "Christmas", "Noel"]];

/** What can be chosen now; the Christmas one comes and goes with its season. */
export const THEMES = ALL.filter(([id]) => id !== "noel" || SEASON);
export const themeNames = THEMES.map(([id, en, tr]) => [id, t(en, tr)] as const);
/** A theme whose season is over gives way to the usual one. */
export const themeShown = (theme: Theme): Theme => (theme === "noel" && !SEASON ? "kick" : theme);
