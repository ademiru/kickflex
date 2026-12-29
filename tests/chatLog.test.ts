import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChatMessage } from "../src/api/types.ts";
import type { ModRow } from "../src/state/chat.ts";
import { activeRestriction, createLog } from "../src/state/chatLog.ts";

const message = (id: number, username: string): ChatMessage => ({
  id: String(id), at: "2026-01-01T00:00:00Z", user: { id: 1, username, slug: username.toLowerCase(), color: null },
  badges: [], replyTo: null, tokens: [],
});
const ban: ModRow = {
  kind: "mod", id: "ban", user: "ADA", action: "ban", at: 100, until: null,
  reason: null, moderator: null, minutes: null, lastMessage: null,
};

test("retained deletion count survives repeated deletes, bulk moderation and eviction", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { log, logVersion, logMessage, logDeleted, logAction, resetLog } = createLog();
  resetLog(1);
  logMessage(message(0, "Ada"));
  logMessage(message(1, "Ada"));
  logDeleted("0");
  logDeleted("0");
  logDeleted("missing");
  assert.equal(log.deletedCount, 1);
  logAction(ban);
  logDeleted("1");
  assert.equal(log.deletedCount, 2);
  for (let i = 2; i <= 8500; i++) {
    logMessage(message(i, "Bob"));
    if (i === 500) logDeleted("500");
  }
  assert.equal(log.deletedCount, 1);
  assert.equal(logVersion.get().deletedCount, 1);
  resetLog(1);
  assert.equal(log.deletedCount, 1);
  resetLog(2);
  assert.equal(log.deletedCount, 0);
  assert.equal(logVersion.get().deletedCount, 0);
});

test("active history excludes superseded bans, lifted timeouts and expired restrictions at the exact boundary", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { log, logAction } = createLog();
  const timeout: ModRow = { ...ban, id: "timeout", user: "Ada", action: "timeout", at: 200, until: 300 };
  logAction(ban);
  assert.equal(activeRestriction(ban, 200), true);
  logAction(timeout);
  assert.equal(activeRestriction(log.actions[1], 201), false);
  assert.equal(activeRestriction(timeout, 299), true);
  assert.equal(activeRestriction(timeout, 300), false);
  logAction({ ...ban, id: "lift", at: 250, action: "unban" });
  assert.deepEqual(log.actions.filter((row) => activeRestriction(row, 250)), []);
});
