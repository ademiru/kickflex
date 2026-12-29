import assert from "node:assert/strict";
import { test } from "node:test";
import { createChatSearch } from "../src/chat/messageText.ts";
import type { Row } from "../src/state/chat.ts";

const reply: Extract<Row, { kind: "msg" }> = {
  kind: "msg", id: "2", odd: false,
  m: {
    id: "2", at: "2026-12-29T11:00:00Z", badges: [],
    user: { id: 1, username: "Işık", slug: "isik", color: null },
    tokens: [{ text: "İyi " }, { emote: { id: 3, name: "Hey", src: "" } }],
    replyTo: { id: "1", user: "Hidden", text: "private" },
  },
};

test("chat search never returns quoted text, notices or a previously indexed message after deletion", () => {
  const search = createChatSearch();
  const rows: Row[] = [reply, { kind: "sys", id: "3", text: "private" }];
  assert.deepEqual(search(rows, "private"), []);
  assert.deepEqual(search(rows, "Hidden"), []);
  assert.deepEqual(search(rows, "iyi"), [reply]);
  const deleted = [{ ...reply, deleted: true }];
  assert.deepEqual(search(deleted, "iyi"), []);
  assert.deepEqual(search(deleted, "Işık"), []);
});

test("chat search folds Turkish casing in handles and searches visible emote names across token boundaries", () => {
  const search = createChatSearch();
  assert.deepEqual(search([reply], " @IŞIK "), [reply]);
  assert.deepEqual(search([reply], "iYi hey"), [reply]);
  assert.deepEqual(search([reply], "@"), []);
});
