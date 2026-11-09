import type { Session } from "./session-do";
import type { PptxConverter } from "./converter";

export interface Env {
  ASSETS: Fetcher;
  BUCKET: R2Bucket;
  SESSION: DurableObjectNamespace<Session>;
  PPTX_CONVERTER: DurableObjectNamespace<PptxConverter>;
  CREATE_LIMITER?: RateLimit;
  LOOKUP_LIMITER?: RateLimit;

  SERVER_SECRET: string;
  SESSION_TTL_SECONDS?: string;
  R2_ACCOUNT_ID?: string;
  R2_BUCKET_NAME?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
}

export function ttlMs(env: Env): number {
  const s = Number(env.SESSION_TTL_SECONDS);
  return (Number.isFinite(s) && s > 0 ? s : 30 * 24 * 3600) * 1000;
}
