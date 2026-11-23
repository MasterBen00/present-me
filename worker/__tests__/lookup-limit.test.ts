import { describe, expect, it } from "vite-plus/test";
import {
  blockStore,
  chargeLookup,
  lookupBlocked,
  type Limiter,
  type LookupLimits,
} from "../lookup-limit";

/** Fixed-window limiter like the Workers binding: `limit` calls per key, then failures. */
function fakeLimiter(limit: number): Limiter & { calls: string[] } {
  const counts = new Map<string, number>();
  const calls: string[] = [];
  return {
    calls,
    async limit({ key }) {
      calls.push(key);
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return { success: n <= limit };
    },
  };
}

function setup() {
  const misses = fakeLimiter(60);
  const hits = fakeLimiter(1000);
  const limits: LookupLimits = { misses, hits, blocks: blockStore(`https://t${Math.random()}`) };
  /** One lookup as a route does it: blocked check, look up, charge. */
  const lookup = async (ip: string, code: string, exists: boolean) =>
    !(await lookupBlocked(limits, ip)) && (await chargeLookup(limits, ip, code, exists));
  return { misses, hits, lookup };
}

describe("code lookup limits", () => {
  it("lets 100 viewers on one IP join a real code, twice each", async () => {
    const { misses, lookup } = setup();
    for (let i = 0; i < 200; i++) expect(await lookup("1.1.1.1", "ABC234", true)).toBe(true);
    expect(misses.calls).toEqual([]);
  });

  it("limits unknown codes to 60 per IP", async () => {
    const { lookup } = setup();
    const results: boolean[] = [];
    for (let i = 0; i < 80; i++) results.push(await lookup("2.2.2.2", `X${i}`, false));
    expect(results.filter(Boolean).length).toBe(60);
    expect(results.slice(60).every((r) => !r)).toBe(true);
  });

  it("once over the miss limit, real codes are refused too (no oracle)", async () => {
    const { hits, lookup } = setup();
    for (let i = 0; i < 61; i++) await lookup("3.3.3.3", `X${i}`, false);
    expect(await lookup("3.3.3.3", "ABC234", true)).toBe(false);
    expect(hits.calls).toEqual([]);
    // Other IPs are unaffected.
    expect(await lookup("4.4.4.4", "ABC234", true)).toBe(true);
  });

  it("charges hits per IP + code", async () => {
    const { hits, lookup } = setup();
    await lookup("5.5.5.5", "ABC234", true);
    expect(hits.calls).toEqual(["5.5.5.5:ABC234"]);
  });

  it("works without limiter bindings", async () => {
    const limits: LookupLimits = { blocks: blockStore("https://none") };
    expect(await chargeLookup(limits, "ip", "ABC234", false)).toBe(true);
    expect(await chargeLookup(limits, "ip", "ABC234", true)).toBe(true);
  });
});
