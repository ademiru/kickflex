import { arrayOf, isObj, isStr, load, save } from "../lib/storage.ts";
import type { Layout } from "./arrange";

export const MAX_TILES = 6;
export const NAME_LIMIT = 48;
const KEY = "multiGroups";

/** Only stable channel identifiers belong in a snapshot, not live data or playback URLs. */
export type Lineup = {
  slugs: string[];
  main: string;
  split: string | null;
  xp: string | null;
  layout: Layout;
};

export type Group = Lineup & { name: string };

export const isLayout = (v: unknown): v is Layout => v === "grid" || v === "focus";
export const groupName = (text: string) => text.normalize().trim().replace(/\s+/g, " ");
const nameKey = (name: string) => groupName(name).toLowerCase().replace(/i\u0307/g, "i");

export function nameTaken(groups: Group[], name: string, except?: Group) {
  const key = nameKey(name);
  return groups.some((group) => group !== except && nameKey(group.name) === key);
}

/** Keep only choices that still belong to the new set of streams. */
export function lineup(slugs: string[], { main, split, xp, layout }: {
  main: string | null; split: string | null; xp: string | null; layout: Layout;
}): Lineup {
  const focus = main && slugs.includes(main) ? main : slugs[0];
  return {
    slugs, layout, main: focus,
    split: split && split !== focus && slugs.includes(split) ? split : null,
    xp: xp && slugs.includes(xp) ? xp : null,
  };
}

function isGroup(v: unknown): v is Group {
  if (!isObj(v) || !isStr(v.name) || !groupName(v.name) || v.name.length > NAME_LIMIT || !isLayout(v.layout)) return false;
  const { slugs, main, split, xp } = v;
  if (!arrayOf(isStr)(slugs) || !slugs.length || slugs.length > MAX_TILES) return false;
  return slugs.every((s) => /^[a-z0-9_-]{1,100}$/i.test(s)) &&
    new Set(slugs.map((s) => s.toLowerCase())).size === slugs.length &&
    isStr(main) && slugs.includes(main) &&
    (split === null || (isStr(split) && split !== main && slugs.includes(split))) &&
    (xp === null || (isStr(xp) && slugs.includes(xp)));
}

function valid(v: unknown): v is Group[] {
  return arrayOf(isGroup)(v) && new Set(v.map((g) => nameKey(g.name))).size === v.length;
}

export function readGroups() {
  const value = load<unknown>(KEY, [], (_): _ is unknown => true);
  return valid(value) ? value : null;
}

/** Preferences are best-effort. Don't report success if storage was full or unavailable. */
export function writeGroups(previous: Group[], groups: Group[]) {
  if (!valid(groups) || JSON.stringify(readGroups()) !== JSON.stringify(previous)) return false;
  save(KEY, groups);
  return JSON.stringify(load<Group[] | null>(KEY, null, valid)) === JSON.stringify(groups);
}
