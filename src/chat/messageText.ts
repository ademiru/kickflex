import type { ChatMessage, Token } from "../api/types";
import type { Row } from "../state/chat";

export const plainText = (tokens: Token[]) => tokens.map((t) => ("emote" in t ? t.emote.name : t.text)).join("");

// Match both Turkish text and ASCII handles regardless of the UI language.
const fold = (s: string) => s.toLowerCase().replace(/i\u0307|ı/g, "i");

/** Only index displayed message bodies, never quoted context, notices or deleted rows. */
export function createChatSearch() {
  const cache = new WeakMap<ChatMessage, { author: string; body: string }>();
  return (rows: Row[], query: string) => {
    const text = fold(query.trim());
    if (!text) return rows;
    const username = text.startsWith("@") ? text.slice(1) : text;
    return rows.filter(row => {
      if (row.kind !== "msg" || row.deleted) return false;
      const { m } = row;
      let entry = cache.get(m);
      if (!entry) {
        entry = { author: fold(m.user.username), body: fold(plainText(m.tokens)) };
        cache.set(m, entry);
      }
      return (!!username && entry.author.includes(username)) || entry.body.includes(text);
    });
  };
}
