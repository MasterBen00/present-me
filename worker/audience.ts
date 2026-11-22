// Pure helpers for polls and Q&A: input cleanup, rate limiting and viewer-facing views.
import {
  POLL_LIMITS,
  QA_LIMITS,
  type Poll,
  type PollInput,
  type PublicPoll,
  type Question,
} from "../shared/protocol";

// Control characters, zero-width characters and bidi overrides/isolates: they can hide or reorder
// text. Everything else is kept as typed; clients render it as plain text.
const UNSAFE_RANGES: [number, number][] = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x2064],
  [0x2066, 0x2069],
  [0xfeff, 0xfeff],
];
const UNSAFE = new RegExp(
  `[${UNSAFE_RANGES.map(([a, b]) => `${String.fromCharCode(a)}-${String.fromCharCode(b)}`).join("")}]`,
  "g",
);

/** Trims, strips unsafe characters, collapses whitespace and cuts to `max` characters. */
export function cleanText(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  const s = v.replace(UNSAFE, " ").replace(/\s+/g, " ").trim();
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max).join("").trimEnd() : s;
}

/** Returns a clean poll input, or an error message. */
export function cleanPollInput(v: unknown): PollInput | { error: string } {
  const o = (v ?? {}) as Partial<PollInput>;
  const question = cleanText(o.question, POLL_LIMITS.question);
  if (!question) return { error: "The poll needs a question" };
  const options = (Array.isArray(o.options) ? o.options : [])
    .slice(0, POLL_LIMITS.maxOptions)
    .map((x) => cleanText(x, POLL_LIMITS.option))
    .filter(Boolean);
  if (options.length < POLL_LIMITS.minOptions)
    return { error: `A poll needs at least ${POLL_LIMITS.minOptions} options` };
  return { question, options };
}

/** What viewers see of a poll: counts only when the presenter shows results. */
export function publicPoll(p: Poll | undefined): PublicPoll | null {
  if (!p || p.status === "draft") return null;
  return {
    id: p.id,
    question: p.question,
    options: p.options,
    status: p.status,
    results: p.showResults ? p.votes : null,
  };
}

/** Viewers never see hidden questions. */
export const visibleQuestions = (qs: Question[]) => qs.filter((q) => !q.hidden);

/**
 * Sliding-window limit for question submission. `recent` holds earlier submit times (ms).
 * Returns the times to keep (including `now`) when allowed, or the seconds to wait.
 */
export function checkAskRate(
  recent: number[],
  now: number,
): { ok: true; recent: number[] } | { ok: false; wait: number } {
  const kept = recent.filter((t) => now - t < QA_LIMITS.windowMs);
  const last = kept.length ? Math.max(...kept) : -Infinity;
  if (now - last < QA_LIMITS.minGapMs)
    return { ok: false, wait: Math.ceil((QA_LIMITS.minGapMs - (now - last)) / 1000) };
  if (kept.length >= QA_LIMITS.perWindow) {
    const oldest = Math.min(...kept);
    return { ok: false, wait: Math.ceil((QA_LIMITS.windowMs - (now - oldest)) / 1000) };
  }
  return { ok: true, recent: [...kept, now] };
}
