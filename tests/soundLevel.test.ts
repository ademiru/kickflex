import assert from "node:assert/strict";
import { test } from "node:test";
import { soundLevel } from "../src/player/soundLevel.ts";

const levels = (...all: [number, number][]) => all.map(([height, bitrate]) => ({ height, bitrate }));

test("the smallest stream with the streamer's own sound", () => {
  assert.equal(soundLevel(levels([1080, 8.8e6], [720, 3.4e6], [480, 1.4e6], [360, 6.3e5], [160, 2.3e5])), 2);
  assert.equal(soundLevel(levels([160, 2.3e5], [360, 6.3e5], [720, 2.4e6])), 2);
});

test("without one, the largest; a stream alone is taken as it is", () => {
  assert.equal(soundLevel(levels([160, 2.3e5], [360, 6.3e5])), 1);
  assert.equal(soundLevel(levels([0, 0])), 0);
});
