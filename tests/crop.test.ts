import assert from "node:assert/strict";
import test from "node:test";
import { cut, fits, maxZoom, saved, widest } from "../src/lib/crop.ts";

const banner = { ratio: 600 / 67, min: 1200, max: 3000 };
const face = { ratio: 1, min: 128, max: 1024 };

test("the first cut is the widest one, in the middle", () => {
  assert.equal(widest(1000, 600, 1), 600);
  assert.deepEqual(cut(1000, 600, face, 1, 500, 300), { x: 200, y: 0, w: 600 });
});

test("a cut never leaves the picture", () => {
  const c = cut(1000, 600, face, 2, 5000, -400);
  assert.deepEqual(c, { x: 700, y: 0, w: 300 });
});

test("zoom stops where Kick would refuse the picture", () => {
  assert.equal(maxZoom(2400, 1000, banner), 2);
  assert.equal(cut(2400, 1000, banner, 9, 1200, 500).w, 1200);
  assert.equal(fits(1100, 1000, banner), false);
  assert.equal(fits(1200, 134, banner), true);
});

test("large pictures shrink, small ones stay as they are", () => {
  assert.deepEqual(saved({ x: 0, y: 0, w: 3000 }, face), [1024, 1024]);
  assert.deepEqual(saved({ x: 0, y: 0, w: 1200 }, banner), [1200, 134]);
});
