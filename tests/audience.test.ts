import assert from "node:assert/strict";
import { test } from "node:test";
import { isGoal, lastMinutes, reached, sampled, summary } from "../src/state/audience.ts";

test("viewer counts are spaced out and another broadcast starts over", () => {
  let s = sampled({ live: null, samples: [] }, 1, 100, 0);
  s = sampled(s, 1, 900, 5_000);
  s = sampled(s, 1, 200, 60_000);
  assert.deepEqual(s.samples.map((x) => x.n), [100, 200]);
  assert.deepEqual(summary(s.samples), { peak: 200, average: 150 });
  assert.deepEqual(sampled(s, 2, 7, 61_000).samples.map((x) => x.n), [7]);
  assert.equal(summary([]), null);
});

test("the running minute is left out of the pulse and quiet minutes are zero", () => {
  assert.deepEqual(lastMinutes([4, 6, 9], 0, 2 * 60_000 + 500, 4), [0, 0, 4, 6]);
  assert.deepEqual(lastMinutes([4], 0, 3 * 60_000, 3), [4, 0, 0]);
});

test("gifts count toward a sub goal and damaged goals are refused", () => {
  const totals = { follows: 3, subs: 2, gifts: 5, kicks: 40, raids: 1 };
  assert.equal(reached(totals, "subs"), 7);
  assert.equal(reached(totals, "kicks"), 40);
  assert.ok(isGoal(null) && isGoal({ kind: "follows", target: 50 }));
  assert.ok(!isGoal({ kind: "raids", target: 5 }) && !isGoal({ kind: "subs", target: 0 }) && !isGoal(3));
});
