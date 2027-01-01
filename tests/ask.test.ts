import assert from "node:assert/strict";
import test from "node:test";
import { askText, chatAnswers, leader, parseAsk, problemOf, shares } from "../src/state/ask.ts";

const YN = ["Evet", "Hayır"] as const;

test("one sentence becomes a question and its options", () => {
  assert.deepEqual(parseAsk("Hangi harita?  Dust, Mirage / Nuke", YN), { title: "Hangi harita?", options: ["Dust", "Mirage", "Nuke"] });
  assert.deepEqual(parseAsk("Sıradaki: korku veya yarış", YN), { title: "Sıradaki", options: ["korku", "yarış"] });
  assert.deepEqual(parseAsk("Devam mı?", YN), { title: "Devam mı?", options: ["Evet", "Hayır"] });
  assert.deepEqual(parseAsk("Kim? Ada, ada, Bob,", YN).options, ["Ada", "Bob"]);
  assert.deepEqual(parseAsk("  ", YN), { title: "", options: [] });
  const a = { title: "Sıradaki", options: ["korku", "yarış"] };
  assert.deepEqual(parseAsk(askText(a), YN), a);
});

test("Kick's limits are named before it refuses", () => {
  const ask = (title: string, ...options: string[]) => ({ title, options });
  assert.equal(problemOf(ask("Win?", "Evet", "Hayır"), "prediction"), null);
  assert.equal(problemOf(ask("Win?", "A", "B", "C"), "prediction"), "many");
  assert.equal(problemOf(ask("Win?", "on altı karakter", "B"), "prediction"), "optionLong");
  assert.equal(problemOf(ask("Win?", "A", "BB"), "poll"), "optionShort");
  assert.equal(problemOf(ask("Win?", "AA"), "poll"), "few");
  assert.equal(problemOf(ask("ş".repeat(65), "AA", "BB"), "poll"), "titleLong");
  assert.equal(problemOf(ask("", "AA", "BB"), "poll"), "title");
});

test("the chat's own answers count people, not messages", () => {
  const said = (user: string, text: string, at = 100) => ({ user, text, at });
  const got = chatAnswers([said("a", "cs2"), said("a", "CS2!"), said("b", "CS2"), said("c", "cs2"), said("d", "valorant"), said("e", "Valorant"),
    said("f", "valorant"), said("g", "VALORANT"), said("h", "!play x"), said("i", "!play x"), said("j", "!play x"), said("k", "eski", 1), said("l", "eski", 1), said("m", "eski", 1)], 50, 4);
  assert.deepEqual(got.map((g) => [g.text.toLowerCase(), g.n]), [["valorant", 4], ["cs2", 3]]);
});

test("shares and the leader", () => {
  assert.deepEqual(shares([3, 1]), [75, 25]);
  assert.deepEqual(shares([0, 0]), [0, 0]);
  assert.equal(leader([1, 4, 2]), 1);
  assert.equal(leader([2, 2]), -1);
  assert.equal(leader([0, 0]), -1);
});
