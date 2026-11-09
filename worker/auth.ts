// Viewer codes and keyed admin tokens.
//
// Admin token = base64url(HMAC-SHA256(SERVER_SECRET, code)) truncated to 22 chars (~132 bits).
// It is derived from the code, so nothing extra is stored, but it cannot be computed without the secret.

/** Crockford base32 without I, L, O, U. */
export const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const CODE_LENGTH = 6;
const TOKEN_LENGTH = 22;

export function generateCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  let out = "";
  // 256 is divisible by 32, so `% 32` has no modulo bias.
  for (const b of bytes) out += CODE_ALPHABET[b % 32];
  return out;
}

/** Uppercases and maps look-alike characters (O→0, I/L→1). Returns null if not a valid code. */
export function normalizeCode(input: string): string | null {
  const code = input.trim().toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1");
  if (code.length !== CODE_LENGTH) return null;
  for (const ch of code) if (!CODE_ALPHABET.includes(ch)) return null;
  return code;
}

const keyCache = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  let key = keyCache.get(secret);
  if (!key) {
    key = crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    keyCache.set(secret, key);
  }
  return key;
}

function base64url(buf: ArrayBuffer): string {
  let bin = "";
  for (const b of new Uint8Array(buf)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function adminToken(secret: string, code: string): Promise<string> {
  if (!secret) throw new Error("SERVER_SECRET is not configured");
  const sig = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    new TextEncoder().encode(`admin:${code}`),
  );
  return base64url(sig).slice(0, TOKEN_LENGTH);
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  const len = Math.max(ea.length, eb.length);
  for (let i = 0; i < len; i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

export async function verifyAdmin(
  secret: string,
  code: string,
  token: string | null | undefined,
): Promise<boolean> {
  if (!token) return false;
  return safeEqual(await adminToken(secret, code), token);
}
