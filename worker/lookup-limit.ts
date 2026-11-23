import type { Env } from "./env";

// Code lookups are rate limited so 6-character codes can't be enumerated, without locking out
// a real audience that shares one IP (a classroom or office joining the same code over NAT).
//
// - Misses (unknown or ended codes) count against LOOKUP_LIMITER, strict and per IP:
//   enumeration is almost all misses.
// - Hits count against JOIN_LIMITER per IP + code, which is loose: knowing a code you can
//   already open reveals nothing new.
// - An IP that goes over the miss limit is blocked for every code, hits included, until the
//   window passes. Otherwise it would get 429 for misses but 200 for hits: an oracle with no limit.

export interface Limiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/** Remembers which limiter keys are currently blocked. */
export interface BlockStore {
  has(key: string): Promise<boolean>;
  add(key: string): Promise<void>;
}

/** LOOKUP_LIMITER's period: how long an IP stays blocked once it is over the miss limit. */
export const BLOCK_MS = 60_000;

const memory = new Map<string, number>();

/**
 * Blocks live in this isolate's memory and in the colo's cache (like the rate limiter itself,
 * which counts per Cloudflare location), so other isolates in the same location see them too.
 */
export function blockStore(origin: string): BlockStore {
  const url = (key: string) => `${origin}/__lookup-blocked/${encodeURIComponent(key)}`;
  const cache = () => (typeof caches === "undefined" ? null : caches.default);
  return {
    async has(key) {
      const until = memory.get(key);
      if (until !== undefined) {
        if (until > Date.now()) return true;
        memory.delete(key);
      }
      return Boolean(await cache()?.match(url(key)));
    },
    async add(key) {
      const now = Date.now();
      for (const [k, until] of memory) if (until <= now) memory.delete(k);
      memory.set(key, now + BLOCK_MS);
      await cache()
        ?.put(
          url(key),
          new Response(null, {
            headers: { "Cache-Control": `max-age=${Math.ceil(BLOCK_MS / 1000)}` },
          }),
        )
        .catch(() => {});
    },
  };
}

export interface LookupLimits {
  /** Strict per-IP limiter, charged for misses only. */
  misses?: Limiter;
  /** Loose per-IP + code limiter, charged for hits. */
  hits?: Limiter;
  blocks: BlockStore;
}

export const lookupLimits = (env: Env, origin: string): LookupLimits => ({
  misses: env.LOOKUP_LIMITER,
  hits: env.JOIN_LIMITER,
  blocks: blockStore(origin),
});

/** Call before looking a code up: true means answer 429 without looking. */
export function lookupBlocked(limits: LookupLimits, key: string): Promise<boolean> {
  return limits.blocks.has(key);
}

/** Call after looking a code up: charges the right limiter. False means answer 429. */
export async function chargeLookup(
  limits: LookupLimits,
  key: string,
  code: string,
  found: boolean,
): Promise<boolean> {
  if (found)
    return limits.hits ? (await limits.hits.limit({ key: `${key}:${code}` })).success : true;
  if (!limits.misses || (await limits.misses.limit({ key })).success) return true;
  await limits.blocks.add(key);
  return false;
}
