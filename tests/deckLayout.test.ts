import assert from "node:assert/strict";
import { test } from "node:test";
import { add, even, isDeck, PANELS, place, PRESETS, put, rects, remove, resize, sameDeck, saveDeck, isSavedDecks, DECKS_MAX, spotAt, step, type Deck } from "../src/state/deckLayout.ts";

/** Two panels beside the chat. */
const DESK: Deck = [{ w: 28, panels: [{ id: "songs", h: 60 }, { id: "links", h: 40 }] }, { w: 72, panels: [{ id: "chat", h: 100 }] }];
const ids = (deck: Deck | null) => deck?.map((c) => c.panels.map((p) => p.id).join("+")).join(" | ");
const full = (deck: Deck) => {
  assert.ok(isDeck(deck));
  assert.ok(Math.abs(deck.reduce((n, c) => n + c.w, 0) - 100) < 1e-6);
  for (const c of deck) assert.ok(Math.abs(c.panels.reduce((n, p) => n + p.h, 0) - 100) < 1e-6);
};

test("presets are valid, and damaged or chatless layouts are refused", () => {
  Object.values(PRESETS).forEach(full);
  for (const bad of [null, [], {}, [{ w: 1, panels: [] }], [{ w: 100, panels: [{ id: "songs", h: 100 }] }],
    [{ w: 0, panels: [{ id: "chat", h: 100 }] }], [{ w: 9, panels: [{ id: "chat", h: 1 }, { id: "chat", h: 1 }] }],
    [{ w: 9, panels: [{ id: "chat", h: 1 }, { id: "gone", h: 1 }] }], [null]]) assert.equal(isDeck(bad), false);
});

test("a panel lands on the chosen side and its old column closes", () => {
  const deck = DESK;
  assert.equal(ids(place(deck, "links", "chat", "right")), "songs | chat | links");
  assert.equal(ids(place(deck, "links", "chat", "top")), "songs | links+chat");
  assert.equal(ids(place(deck, "links", "songs", "top")), "links+songs | chat");
  assert.equal(ids(place(place(deck, "links", "chat", "bottom"), "songs", "chat", "left")), "songs | chat+links");
  assert.deepEqual(place(deck, "chat", "songs", "left").map((c) => Math.round(c.w)), [72, 28]);
  assert.equal(place(deck, "chat", "chat", "left"), deck);
  full(place(deck, "chat", "songs", "bottom"));
});

test("every panel can be added and removed, but never the chat", () => {
  let deck: Deck = PRESETS.chat;
  for (const id of PANELS) full((deck = add(deck, id)));
  assert.equal(deck.flatMap((c) => c.panels).length, PANELS.length);
  for (const id of PANELS) full((deck = remove(deck, id)));
  assert.equal(ids(deck), "chat");
});

test("steps swap, change column, open one at the edge, and stop at the end", () => {
  const deck = DESK;
  assert.equal(ids(step(deck, "links", "top")), "links+songs | chat");
  assert.equal(step(deck, "links", "bottom"), null);
  assert.equal(ids(step(deck, "songs", "left")), "songs | links | chat");
  assert.equal(ids(step(deck, "songs", "right")), "links | chat+songs");
  assert.equal(step(deck, "chat", "right"), null);
  assert.equal(ids(step(remove(deck, "links"), "chat", "left")), "chat | songs");
});

test("edges move only their neighbours and respect the minimum", () => {
  const deck: Deck = [{ w: 32, panels: [{ id: "video", h: 42 }, { id: "events", h: 58 }] }, { w: 38, panels: [{ id: "chat", h: 100 }] }, { w: 30, panels: [{ id: "mod", h: 55 }, { id: "log", h: 45 }] }];
  assert.deepEqual(resize(deck, 0, null, 5, 15).map((c) => c.w), [37, 33, 30]);
  assert.deepEqual(resize(deck, 0, null, -90, 15).map((c) => c.w), [15, 55, 30]);
  assert.deepEqual(resize(deck, 2, 0, 90, 20)[2].panels.map((p) => p.h), [80, 20]);
  const { panels, edges } = rects(deck);
  assert.deepEqual(panels.get("log"), { x: 70, y: 55, w: 30, h: 45 });
  assert.equal(edges.length, 4);
});

test("the nearest edge of what stands there decides the landing", () => {
  const deck = DESK;
  // Without the links, songs fill the left column.
  assert.deepEqual(spotAt(deck, "links", 14, 4, null), { at: "songs", side: "top" });
  assert.deepEqual(spotAt(deck, "links", 14, 96, null), { at: "songs", side: "bottom" });
  assert.deepEqual(spotAt(deck, "links", 98, 50, null), { at: "chat", side: "right" });
  assert.deepEqual(spotAt(deck, "links", 400, 50, null), { at: "chat", side: "right" });
  assert.equal(spotAt(PRESETS.chat, "chat", 50, 50, null), null);
});

test("a landing place holds on until another edge is clearly nearer", () => {
  const was = { at: "chat", side: "left" } as const;
  assert.equal(spotAt(DESK, "links", 28 + 72 * 0.3, 27, was), was);
  assert.equal(spotAt(DESK, "links", 28 + 72 * 0.3, 15, was)?.side, "top");
});

test("put back where it was, a panel changes nothing", () => {
  const deck = DESK;
  assert.equal(put(deck, "links", { at: "songs", side: "bottom" }), deck);
  assert.equal(put(deck, "links", null), deck);
  assert.equal(ids(put(deck, "links", { at: "chat", side: "right" })), "songs | chat | links");
});

test("wherever a panel is held, it lands under the pointer and the deck stays whole", () => {
  for (const deck of Object.values(PRESETS)) for (const { id } of deck.flatMap((c) => c.panels)) {
    for (let x = 1; x < 100; x += 7) for (let y = 1; y < 100; y += 7) full(put(deck, id, spotAt(deck, id, x, y, null)));
  }
});

test("an edge can be evened out", () => {
  assert.deepEqual(even(PRESETS.moderator, 0, null).map((c) => c.w), [36, 36, 28]);
  assert.deepEqual(even(DESK, 0, 0)[0].panels.map((p) => p.h), [50, 50]);
});

test("moderators get the stream larger than anything else", () => {
  const { panels } = rects(PRESETS.moderator);
  const area = (id: "video" | "chat" | "control" | "log") => panels.get(id)!.w * panels.get(id)!.h;
  for (const other of ["control", "log"] as const) assert.ok(area("video") > area(other));
  assert.ok(panels.get("video")!.w > panels.get("chat")!.w);
});

test("own templates are saved once per name, up to a limit, and damaged lists are refused", () => {
  const one = saveDeck([], "  Gece   yayını ", DESK)!;
  assert.deepEqual(one, [{ name: "Gece yayını", deck: DESK }]);
  assert.deepEqual(saveDeck(one, "Gece yayını", PRESETS.chat), [{ name: "Gece yayını", deck: PRESETS.chat }]);
  assert.equal(saveDeck(one, "   ", DESK), null);
  const full = Array.from({ length: DECKS_MAX }, (_, i) => ({ name: `d${i}`, deck: DESK }));
  assert.equal(saveDeck(full, "one more", DESK), null);
  assert.equal(saveDeck(full, "d3", PRESETS.chat)!.length, DECKS_MAX);
  assert.ok(isSavedDecks(full));
  for (const bad of [null, [{ name: "", deck: DESK }], [{ name: "a", deck: [] }], [...one, ...one], [null]]) assert.equal(isSavedDecks(bad), false);
});

test("the layout in use is recognised until something really moved", () => {
  assert.ok(sameDeck(DESK, resize(DESK, 0, null, 0.2, 5)));
  assert.equal(sameDeck(DESK, resize(DESK, 0, null, 4, 5)), false);
  assert.equal(sameDeck(DESK, place(DESK, "links", "chat", "right")), false);
  assert.equal(sameDeck(DESK, PRESETS.chat), false);
});
