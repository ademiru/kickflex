import assert from "node:assert/strict";
import { test } from "node:test";
import { Hat } from "../src/lib/hat.ts";

const tip = (h: Hat) => ({ ...h.links[h.links.length - 1] });

test("the hat hangs still until something touches it", () => {
  const hat = new Hat();
  assert.equal(hat.run(0.016), false);
  assert.equal(hat.brush({ x: 300, y: 300 }, 40, 0), false);
});

test("a passing pointer swings the tip and it comes back to rest", () => {
  const hat = new Hat();
  const rest = tip(hat);
  assert.equal(hat.brush({ x: rest.x, y: rest.y }, -30, -10), true);
  let far = 0;
  let frames = 0;
  while (hat.run(1 / 60) && frames < 1200) {
    frames++;
    far = Math.max(far, Math.hypot(tip(hat).x - rest.x, tip(hat).y - rest.y));
  }
  assert.ok(far > 3, `moved ${far}`);
  assert.ok(frames > 20 && frames < 600, `${frames} frames`);
  assert.ok(Math.hypot(tip(hat).x - rest.x, tip(hat).y - rest.y) < 0.5);
});

test("hard shaking neither stretches the cloth nor breaks it", () => {
  const hat = new Hat();
  const long = (i: number) => Math.hypot(hat.links[i].x - hat.links[i - 1].x, hat.links[i].y - hat.links[i - 1].y);
  const before = [1, 2, 3].map(long);
  for (let i = 0; i < 400; i++) {
    hat.brush(tip(hat), i % 2 ? 900 : -900, i % 3 ? 700 : -700);
    hat.run(1 / 60);
  }
  for (const l of hat.links) assert.ok(Number.isFinite(l.x + l.y) && Math.abs(l.x) < 120 && Math.abs(l.y) < 120);
  [1, 2, 3].forEach((n, i) => assert.ok(Math.abs(long(n) - before[i]) < 1.5));
});
