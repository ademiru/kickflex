import assert from "node:assert/strict";
import { test } from "node:test";
import { previewLevel } from "../src/player/previewLevel.ts";

const kick = [0, 160, 360, 480, 720, 1080].map((height) => ({ height }));
const height = (pixels: number, levels = kick) => levels[previewLevel(levels, pixels)]?.height;

test("a preview takes the size it is shown at", () => {
  assert.equal(height(150), 160);
  assert.equal(height(250), 360);
  assert.equal(height(420), 360);
  assert.equal(height(500), 480);
  assert.equal(height(640), 720);
});

test("no preview goes above 720p, whatever the order of the list", () => {
  assert.equal(height(2000), 720);
  assert.equal(height(2000, [...kick].reverse()), 720);
  assert.equal(height(250, [...kick].reverse()), 360);
});

test("a stream with a single picture still has a preview", () => {
  assert.equal(height(200, [{ height: 1080 }]), 1080);
  assert.equal(previewLevel([{ height: 0 }], 200), -1);
});
