import { test } from "node:test";
import assert from "node:assert/strict";
import { LiveSync } from "../src/player/liveSync.ts";

function fixture(bandwidth: number) {
  let tick = () => {};
  let stall = () => {};
  const hls = {
    levels: [700_000, 2_000_000, 5_000_000].map((bitrate) => ({ bitrate })),
    config: { preserveManualLevelOnError: false }, loadLevel: -1, startLevel: -1,
  };
  const video = {
    addEventListener(_: string, fn: () => void) { stall = fn; },
    currentTime: 7, buffered: { length: 1, end: () => 10 }, readyState: 4, playbackRate: 1,
  };
  Object.assign(globalThis, { window: { setInterval(fn: () => void) { tick = fn; } } });
  const sync = new LiveSync(hls as any, video as any, {
    mode: () => "balanced", bandwidth, onDead() {}, onBandwidth() {},
  });
  return { sync, hls, video, tick, stall };
}

test("manual selection survives network errors and auto re-enables fallback", () => {
  const { sync, hls } = fixture(900_000);
  sync.setLevel(2);
  assert.equal(hls.config.preserveManualLevelOnError, true);
  sync.setLevel(-1);
  assert.equal(hls.config.preserveManualLevelOnError, false);
  assert.equal(hls.loadLevel, 0);
});

test("auto backs off on repeated stalls even while waiting for frames", (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const { sync, hls, video, tick, stall } = fixture(8_000_000);
  sync.setLevel(-1);
  tick();
  now = 4000;
  video.readyState = 2;
  stall();
  stall();
  assert.equal(hls.loadLevel, 1);
  stall();
  assert.equal(hls.loadLevel, 1);
});

test("auto avoids an early upgrade without bandwidth for the next rendition", (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const { sync, hls, tick } = fixture(900_000);
  sync.setLevel(-1);
  now = 21_000;
  tick();
  assert.equal(hls.loadLevel, 0);
});

test("a prolonged stall lowers auto quality without overriding manual selection", (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  for (const choice of [-1, 2]) {
    const { sync, hls, video, tick, stall } = fixture(8_000_000);
    sync.setLevel(choice);
    tick();
    video.readyState = 2;
    video.currentTime = 10;
    stall();
    now += 4500;
    tick();
    assert.equal(hls.loadLevel, choice === -1 ? 1 : 2);
  }
});

test("waking from sleep reconnects at once, a slow timer alone does not", (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  t.mock.method(Date, "now", () => now);
  for (const [played, asked] of [[0, 1], [60, 0]]) {
    const { sync, video, tick } = fixture(8_000_000);
    let dead = 0;
    (sync as any).opts.onDead = () => { dead++; };
    now += 250;
    tick();
    now += 60_000;
    video.currentTime += played;
    video.buffered.end = () => video.currentTime + 3;
    tick();
    assert.equal(dead, asked);
  }
});
