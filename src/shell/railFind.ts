import type { FollowedChannel, LiveCard } from "../api/types";
import type { ChannelRef } from "../state/library";

export type Found = { channel: ChannelRef; stream: FollowedChannel["live"] | LiveCard | undefined };

const MOST = 40;
/** Names are typed without caring about case or Turkish letters: "isik" finds "Işık". */
export const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i");

/**
 * Channels the sidebar already knows whose name holds `query`: live ones first, then names that begin
 * with it. A pinned channel that isn't followed has no known state (`undefined`).
 */
export function findChannels(query: string, followed: readonly FollowedChannel[], pinned: readonly ChannelRef[], popular: readonly LiveCard[]): Found[] {
  const q = plain(query.trim());
  if (!q) return [];
  const all = new Map<string, Found>();
  for (const c of followed) all.set(c.slug, { channel: c, stream: c.live });
  for (const c of popular) if (!all.has(c.slug)) all.set(c.slug, { channel: c, stream: c });
  for (const c of pinned) if (!all.has(c.slug)) all.set(c.slug, { channel: c, stream: undefined });
  const rank = ({ channel, stream }: Found) =>
    (stream ? 0 : 2) + (plain(channel.name).startsWith(q) || channel.slug.startsWith(q) ? 0 : 1);
  return [...all.values()]
    .filter(({ channel }) => plain(channel.name).includes(q) || channel.slug.includes(q))
    .sort((a, b) => rank(a) - rank(b) || (b.stream?.viewers ?? 0) - (a.stream?.viewers ?? 0))
    .slice(0, MOST);
}
