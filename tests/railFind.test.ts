import assert from "node:assert/strict";
import { test } from "node:test";
import { findChannels } from "../src/shell/railFind.ts";

const live = (viewers: number) => ({ title: "", viewers, category: null, thumbnail: null, startedAt: "" });
const ch = (slug: string, name: string, viewers?: number) => ({ slug, name, avatar: null, live: viewers === undefined ? null : live(viewers) });

test("live channels come first, then names that begin with the text", () => {
  const followed = [ch("a-kan", "Akan"), ch("kanal", "Kanal"), ch("okan", "Okan", 5), ch("kanka", "Kanka", 2), ch("x", "Başka")];
  assert.deepEqual(findChannels("kan", followed, [], []).map((f) => f.channel.slug), ["kanka", "okan", "kanal", "a-kan"]);
});

test("Turkish letters and case don't matter; a channel is found once", () => {
  const followed = [ch("isik", "IŞIK")];
  const pinned = [{ slug: "isik", name: "IŞIK", avatar: null }, { slug: "isil", name: "Işıl", avatar: null }];
  const found = findChannels("ışı", followed, pinned, []);
  assert.deepEqual(found.map((f) => [f.channel.slug, f.stream]), [["isik", null], ["isil", undefined]]);
  assert.deepEqual(findChannels("  ", followed, pinned, []), []);
});
