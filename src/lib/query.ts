import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, toApiError } from "../api/commands";
import { isNum, isObj, load, save } from "./storage";

type Entry = {
  data?: unknown;
  error?: ApiError;
  at: number;
  /** When `data` was last confirmed by Kick (ms). */
  okAt?: number;
  inflight?: Promise<unknown>;
  /** Failures in a row, and whether the running request is our own retry. */
  tries?: number;
  quiet?: boolean;
};

const cache = new Map<string, Entry>();
type Fetcher = () => Promise<unknown>;
// A component can switch keys while another still watches the old one.
const listeners = new Map<string, Map<() => void, Fetcher>>();
const fetcherFor = (key: string) => listeners.get(key)?.values().next().value;

// ---------------------------------------------------------------- kept on disk

type Keeper = { valid: (d: unknown) => boolean; restore: (d: unknown, ageMs: number) => unknown };
const keepers: [prefix: string, Keeper][] = [];

/** Keeps the last good answer across restarts, so a page opens with it even while Kick refuses. */
export function keepOnDisk<T>(prefix: string, valid: (d: unknown) => d is T, restore: (d: T, ageMs: number) => T = (d) => d) {
  keepers.push([prefix, { valid, restore: (d, age) => restore(d as T, age) }]);
}
const keeperOf = (key: string) => keepers.find(([prefix]) => key.startsWith(prefix))?.[1];
const isKept = (v: unknown): v is { data: unknown; at: number } => isObj(v) && "data" in v && isNum(v.at);

function entryOf(key: string): Entry | undefined {
  const entry = cache.get(key);
  if (entry) return entry;
  const keeper = keeperOf(key);
  const kept = keeper && load<{ data: unknown; at: number } | null>(`cache.${key}`, null, (v): v is { data: unknown; at: number } => isKept(v));
  if (!kept || !keeper.valid(kept.data)) return undefined;
  const restored: Entry = { data: keeper.restore(kept.data, Date.now() - kept.at), at: 0, okAt: kept.at };
  cache.set(key, restored);
  return restored;
}

// ---------------------------------------------------------------- retry

const RETRY_FIRST = 8_000;
const RETRY_LONGEST = 120_000;
const retries = new Map<string, number>();

/** Keeps trying what is on screen after a passing failure, further apart each time. */
function retryLater(key: string, tries: number) {
  window.clearTimeout(retries.get(key));
  const wait = Math.min(RETRY_FIRST * 2 ** (tries - 1), RETRY_LONGEST) * (0.8 + Math.random() * 0.4);
  retries.set(key, window.setTimeout(() => {
    retries.delete(key);
    const fn = fetcherFor(key);
    const entry = cache.get(key);
    if (!fn || entry?.inflight || !entry?.error) return;
    cache.set(key, { ...entry, quiet: true });
    fetchQuery(key, fn).catch(() => {});
  }, wait));
}

// ---------------------------------------------------------------- let go

const KEEP_MS = 15 * 60_000;
const SWEEP_MS = 5 * 60_000;

/** Forgets what nothing has shown or read again for a while; without this a long evening only ever grows. */
export function sweep(now = Date.now()) {
  for (const [key, e] of cache) {
    if (!listeners.has(key) && !e.inflight && now - Math.max(e.at, e.okAt ?? 0) > KEEP_MS) cache.delete(key);
  }
}
let swept = Date.now();

function notify(key: string) {
  listeners.get(key)?.forEach((_, notifyView) => notifyView());
}

/** Fetches through the shared cache. Concurrent callers share one request. */
export function fetchQuery<T>(key: string, fn: () => Promise<T>, maxAge = 0): Promise<T> {
  const entry = entryOf(key);
  if (entry?.inflight) return entry.inflight as Promise<T>;
  if (maxAge && entry && Date.now() - entry.at < maxAge) {
    if (entry.error) return Promise.reject(entry.error);
    if (entry.data !== undefined) return Promise.resolve(entry.data as T);
  }
  if (Date.now() - swept > SWEEP_MS) {
    swept = Date.now();
    sweep();
  }
  const p = fn().then(
    (data) => {
      const at = Date.now();
      cache.set(key, { data, at, okAt: at });
      if (keeperOf(key)) save(`cache.${key}`, { data, at });
      notify(key);
      return data;
    },
    (e: unknown) => {
      const error = toApiError(e);
      const prev = cache.get(key);
      const tries = (prev?.tries ?? 0) + 1;
      cache.set(key, { data: prev?.data, okAt: prev?.okAt, error, at: Date.now(), tries });
      if (error.kind === "rateLimited" || error.kind === "network") retryLater(key, tries);
      notify(key);
      throw error;
    },
  );
  cache.set(key, { ...(entry ?? { at: 0 }), inflight: p });
  return p;
}

/** What is cached under `key` right now, without asking for it. */
export const peekQuery = <T>(key: string) => cache.get(key)?.data as T | undefined;

/** Updates cached data in place (optimistic updates); no-op when nothing is cached under `key`. */
export function updateQueryData<T>(key: string, update: (prev: T) => T) {
  const entry = cache.get(key);
  if (entry?.data === undefined) return;
  cache.set(key, { ...entry, data: update(entry.data as T) });
  notify(key);
}

/** Marks matching entries stale and refetches the ones currently rendered. */
export function invalidate(prefix: string) {
  for (const [key, e] of cache) {
    if (!key.startsWith(prefix)) continue;
    e.at = 0;
    const fn = fetcherFor(key);
    if (fn) fetchQuery(key, fn).catch(() => {});
  }
}

/** An answer this fresh is still the current one: pressing refresh twice must not run into Kick's limit. */
const JUST_READ = 5_000;
const justRead = (e: Entry | undefined) => !!e && !e.error && Date.now() - e.at < JUST_READ;

/** Marks everything old. What is not on screen is asked for again when it is next shown. */
export function expireAll() {
  for (const e of cache.values()) if (!justRead(e)) e.at = 0;
}

/** Asks again for everything on screen; false when Kick refused any of it. */
export async function refetchShown(): Promise<boolean> {
  const running: Promise<unknown>[] = [];
  for (const key of listeners.keys()) {
    const fn = fetcherFor(key);
    if (fn && !justRead(cache.get(key))) running.push(fetchQuery(key, fn));
  }
  return (await Promise.allSettled(running)).every((r) => r.status === "fulfilled");
}

export type Query<T> = {
  data: T | undefined;
  error: ApiError | null;
  loading: boolean;
  reload: () => void;
  /** When the shown data was last confirmed (ms); 0 before any. */
  okAt: number;
};

/**
 * Stale-while-revalidate data hook keyed by string. `key === null` disables it.
 * Cached data renders immediately on revisit; it refetches when older than `staleMs`.
 */
export function useQuery<T>(key: string | null, fn: () => Promise<T>, staleMs = 30_000): Query<T> {
  const fnRef = useRef(fn);
  useEffect(() => { fnRef.current = fn; });
  const [, force] = useState(0);
  const entry = key ? entryOf(key) : undefined;

  const run = useCallback(() => {
    if (!key) return;
    fetchQuery(key, () => fnRef.current()).catch(() => {});
  }, [key]);

  useEffect(() => {
    if (!key) return;
    let views = listeners.get(key);
    if (!views) listeners.set(key, (views = new Map()));
    const refresh = () => force((n) => n + 1);
    views.set(refresh, () => fnRef.current());
    const e = cache.get(key);
    if (!e || (!e.inflight && Date.now() - e.at > staleMs)) run();
    return () => {
      views.delete(refresh);
      if (!views.size) listeners.delete(key);
    };
  }, [key, run, staleMs]);

  return {
    data: entry?.data as T | undefined,
    error: entry?.error && (!entry.inflight || entry.quiet) ? entry.error : null,
    loading: !!key && (!entry || (!!entry.inflight && !entry.quiet && entry.data === undefined)),
    reload: run,
    okAt: entry?.okAt ?? 0,
  };
}
