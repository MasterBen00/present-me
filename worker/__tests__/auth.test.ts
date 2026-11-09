import { describe, expect, it } from "vite-plus/test";
import {
  CODE_ALPHABET,
  adminToken,
  generateCode,
  normalizeCode,
  safeEqual,
  verifyAdmin,
} from "../auth";
import { parseEmbedUrl, parseYouTubeId } from "../youtube";

describe("viewer codes", () => {
  it("generates 6 chars from the Crockford alphabet", () => {
    for (let i = 0; i < 200; i++) {
      const code = generateCode();
      expect(code).toHaveLength(6);
      for (const ch of code) expect(CODE_ALPHABET).toContain(ch);
    }
  });

  it("normalizes case and look-alike characters", () => {
    expect(normalizeCode(" ab0cd1 ")).toBe("AB0CD1");
    expect(normalizeCode("abocdl")).toBe("AB0CD1");
    expect(normalizeCode("ABCDE")).toBeNull();
    expect(normalizeCode("ABCDEU")).toBeNull();
  });
});

describe("admin token", () => {
  it("is deterministic per secret and code", async () => {
    const a = await adminToken("secret", "ABC123");
    expect(a).toHaveLength(22);
    expect(await adminToken("secret", "ABC123")).toBe(a);
    expect(await adminToken("secret", "ABC124")).not.toBe(a);
    expect(await adminToken("other", "ABC123")).not.toBe(a);
  });

  it("verifies only the right token", async () => {
    const t = await adminToken("secret", "ABC123");
    expect(await verifyAdmin("secret", "ABC123", t)).toBe(true);
    expect(
      await verifyAdmin("secret", "ABC123", t.slice(0, -1) + (t.endsWith("A") ? "B" : "A")),
    ).toBe(false);
    expect(await verifyAdmin("secret", "ABC123", null)).toBe(false);
    expect(await verifyAdmin("secret", "ABC124", t)).toBe(false);
  });

  it("can't be derived from a plain hash of the code", async () => {
    const plain = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("ABC123"));
    const b64 = btoa(String.fromCharCode(...new Uint8Array(plain)))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .slice(0, 22);
    expect(await verifyAdmin("secret", "ABC123", b64)).toBe(false);
  });

  it("compares in constant time correctly", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("parseYouTubeId", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?t=10", "dQw4w9WgXcQ"],
    ["https://youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://evil.com/watch?v=dQw4w9WgXcQ", null],
    ["not a url", null],
  ])("%s", (input, expected) => {
    expect(parseYouTubeId(input)).toBe(expected);
  });
});

describe("parseEmbedUrl", () => {
  it.each([
    ["https://codepen.io/pen/abc", "https://codepen.io/pen/abc"],
    ["  https://example.com  ", "https://example.com/"],
    ["http://example.com", null],
    ["javascript:alert(1)", null],
    ["data:text/html,<b>x</b>", null],
    ["https://user:pass@example.com", null],
    ["https://localhost", null],
    ["not a url", null],
  ])("%s", (input, expected) => {
    expect(parseEmbedUrl(input)).toBe(expected);
  });
});
