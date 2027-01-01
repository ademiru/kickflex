import assert from "node:assert/strict";
import test from "node:test";
import { graceText } from "../src/lib/pinGrace.ts";

const now = Date.parse("2027-01-01T12:00:00Z");
const vod = (expiresAt: string | null) => ({ id: "v", title: "", startedAt: "", durationMs: 0, views: 0, category: null, thumbnail: null, expiresAt });
const room = { left: 1, most: 3, graceMinutes: 1440 };

test("unpinning warns only when Kick would delete the broadcast soon", () => {
  assert.deepEqual(graceText(room, vod("2027-01-20T00:00:00Z"), now), { until: Date.parse("2027-01-20T00:00:00Z") });
  assert.deepEqual(graceText(room, vod("2026-12-01T00:00:00Z"), now), { hours: 24 });
  assert.deepEqual(graceText(undefined, vod("2026-12-01T00:00:00Z"), now), { hours: 1 });
  assert.equal(graceText(room, vod(null), now), null);
});
