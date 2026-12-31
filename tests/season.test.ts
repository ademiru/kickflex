import assert from "node:assert/strict";
import { test } from "node:test";
import { inSeason, newYear, split } from "../src/lib/season.ts";

test("decorations are up from 15 December to 10 January", () => {
  for (const [date, up] of [["2026-12-14T23:59", false], ["2026-12-15T00:00", true], ["2027-01-10T23:59", true], ["2027-01-11T00:00", false], ["2027-07-01T12:00", false]] as const)
    assert.equal(inSeason(new Date(date)), up, date);
});

test("the countdown runs to local midnight and then stays at zero", () => {
  assert.deepEqual(newYear(new Date(2026, 11, 31, 23, 59, 50)), { year: 2027, left: 10_000 });
  assert.deepEqual(newYear(new Date(2027, 0, 1)), { year: 2027, left: 0 });
});

test("time is split into whole parts", () => {
  assert.deepEqual(split(90_061_000), [1, 1, 1, 1]);
  assert.deepEqual(split(500), [0, 0, 0, 1]);
  assert.deepEqual(split(0), [0, 0, 0, 0]);
});
