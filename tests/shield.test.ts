import assert from "node:assert/strict";
import { test } from "node:test";
import { lower, raise } from "../src/state/shield.ts";

const modes = (slow: number | null, followersOnly: number | null) => ({ slow, followersOnly, subscribersOnly: false, emotesOnly: false }) as Parameters<typeof raise>[0];

test("the shield raises only weaker rules and remembers them", () => {
  assert.deepEqual(raise(modes(null, 0)), {
    up: [{ mode: "slow", on: true, value: 10 }, { mode: "followers", on: true, value: 10 }],
    down: [{ mode: "slow", on: false, value: null }, { mode: "followers", on: true, value: 0 }],
  });
  assert.deepEqual(raise(modes(30, 1440)), { up: [], down: [] });
});

test("taking it down leaves rules changed meanwhile", () => {
  const { down } = raise(modes(5, null));
  assert.deepEqual(lower(down, modes(10, 60)), [{ mode: "slow", on: true, value: 5 }]);
  assert.equal(lower(down, modes(10, 10)).length, 2);
});
