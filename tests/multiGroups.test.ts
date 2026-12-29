import assert from "node:assert/strict";
import { test } from "node:test";
import { lineup, nameTaken, readGroups, writeGroups, type Group } from "../src/multi/groups.ts";

const saved: Group = {
  name: "İki Kanal", slugs: ["b", "a"], layout: "focus", main: "a", split: "b", xp: "b",
};

test("group names ignore whitespace and case without blocking a rename of the same group", () => {
  assert.equal(nameTaken([saved], "  iki   kanal "), true);
  assert.equal(nameTaken([saved], "iki kanal", saved), false);
});

test("switching to tabs drops departed XP and never opens the same chat twice", () => {
  assert.deepEqual(lineup(["b", "c"], { ...saved, xp: "a" }), {
    slugs: ["b", "c"], main: "b", split: null, xp: null, layout: "focus",
  });
});

test("ordered groups survive reload; stale, duplicate and oversized changes cannot overwrite them", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  } });
  try {
    const groups = [{ name: saved.name, ...lineup(saved.slugs, saved) }];
    assert.equal(writeGroups([], groups), true);
    assert.equal(writeGroups([], [{ ...saved, name: "Other" }]), false);
    assert.equal(writeGroups(groups, [saved, { ...saved, name: "iki kanal" }]), false);
    assert.equal(writeGroups(groups, [{ ...saved, slugs: ["a", "b", "a"] }]), false);
    assert.equal(writeGroups(groups, [{ ...saved, slugs: [..."abcdefg"] }]), false);
    assert.deepEqual(readGroups(), [saved]);
    assert.equal(writeGroups(groups, []), true);
    assert.deepEqual(readGroups(), []);
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
