import { t } from "../lib/i18n";
import type { Prefs } from "./prefs";

export type Theme = Prefs["theme"];

export const THEMES: readonly (readonly [Theme, en: string, tr: string])[] = [["kick", "Kick", "Kick"], ["glass", "Clear", "Şeffaf"], ["oled", "OLED", "OLED"], ["rust", "Rust", "Pas"], ["noel", "Pine", "Çam"]];
export const themeNames = THEMES.map(([id, en, tr]) => [id, t(en, tr)] as const);
