import assert from "node:assert/strict";
import { test } from "node:test";
import { arranged, boxAt, moved, reordered } from "../src/lib/arrange.ts";

test("a saved order keeps its places, drops what is gone and gains what is new", () => {
  assert.deepEqual(arranged(["c", "gone", "a", "a"], ["a", "b", "c"]), ["c", "a", "b"]);
  assert.deepEqual(arranged([], ["a", "b"]), ["a", "b"]);
});

test("hidden ones keep their places while the shown are reordered", () => {
  assert.deepEqual(reordered(["a", "x", "b", "c"], ["c", "a", "b"]), ["c", "x", "a", "b"]);
});

test("a piece moves both ways without touching the original", () => {
  const list = ["a", "b", "c", "d"];
  assert.deepEqual(moved(list, 0, 2), ["b", "c", "a", "d"]);
  assert.deepEqual(moved(list, 3, 0), ["d", "a", "b", "c"]);
  assert.deepEqual(list, ["a", "b", "c", "d"]);
});

test("a point between boxes belongs to none", () => {
  const boxes = [{ x: 0, y: 0, w: 10, h: 10 }, { x: 14, y: 0, w: 10, h: 10 }];
  assert.equal(boxAt(boxes, 9, 5), 0);
  assert.equal(boxAt(boxes, 12, 5), -1);
  assert.equal(boxAt(boxes, 14, 5), 1);
});
