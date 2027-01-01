import type { Prize } from "../api/types";
import { t } from "./i18n";

const RARITY: Record<string, () => string> = {
  common: () => t("Common", "Sıradan"),
  uncommon: () => t("Uncommon", "Az bulunur"),
  rare: () => t("Rare", "Nadir"),
  epic: () => t("Epic", "Epik"),
  legendary: () => t("Legendary", "Efsanevi"),
  mythic: () => t("Mythic", "Mitik"),
};
export const rarity = (r: string | null | undefined) => (r && RARITY[r]?.()) ?? r ?? "";

/** Kick names few prizes; the kind says more than an id would. */
export function prizeLabel(p: Prize) {
  if (p.name) return p.name;
  const kind = p.kind ?? (/\/emotes?\//.test(p.thumbnail ?? "") ? "emote" : null);
  return kind === "emote" ? t("Emote", "Emote") : kind === "badge" ? t("Badge", "Rozet") : t("Reward", "Ödül");
}
