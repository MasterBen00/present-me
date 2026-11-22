import { describe, expect, it } from "vite-plus/test";
import { QA_LIMITS, type Poll } from "../../shared/protocol";
import { checkAskRate, cleanPollInput, cleanText, publicPoll, visibleQuestions } from "../audience";

describe("cleanText", () => {
  it("trims, collapses whitespace and strips control and bidi characters", () => {
    expect(cleanText("  hello\n\n  world\t ", 100)).toBe("hello world");
    expect(cleanText("a\u0000b\u202ec\u200bd", 100)).toBe("a b c d");
  });
  it("keeps markup as plain text and cuts by character, not UTF-16 unit", () => {
    expect(cleanText("<b>hi</b>", 100)).toBe("<b>hi</b>");
    expect(cleanText("😀😀😀", 2)).toBe("😀😀");
  });
  it("returns empty for non-strings", () => {
    expect(cleanText(42, 10)).toBe("");
    expect(cleanText(undefined, 10)).toBe("");
  });
});

describe("cleanPollInput", () => {
  it("requires a question and two non-empty options", () => {
    expect(cleanPollInput({ question: " ", options: ["a", "b"] })).toHaveProperty("error");
    expect(cleanPollInput({ question: "Q", options: ["a", "  "] })).toHaveProperty("error");
    expect(cleanPollInput({ question: "Q", options: "nope" })).toHaveProperty("error");
  });
  it("keeps at most six options", () => {
    const r = cleanPollInput({ question: "Q", options: ["1", "2", "3", "4", "5", "6", "7"] });
    expect(r).toEqual({ question: "Q", options: ["1", "2", "3", "4", "5", "6"] });
  });
});

describe("publicPoll", () => {
  const poll: Poll = {
    id: "p",
    question: "Q",
    options: ["a", "b"],
    votes: [3, 1],
    status: "live",
    showResults: false,
    createdAt: 0,
  };
  it("hides counts until results are shown, and never shows drafts", () => {
    expect(publicPoll(poll)?.results).toBeNull();
    expect(publicPoll({ ...poll, showResults: true })?.results).toEqual([3, 1]);
    expect(publicPoll({ ...poll, status: "draft" })).toBeNull();
    expect(publicPoll(undefined)).toBeNull();
  });
});

describe("visibleQuestions", () => {
  it("drops hidden questions", () => {
    const q = { id: "1", text: "t", name: "", votes: 0, createdAt: 0, answered: false };
    expect(visibleQuestions([q as never, { ...q, id: "2", hidden: true }])).toHaveLength(1);
  });
});

describe("checkAskRate", () => {
  it("enforces a gap and a per-window cap", () => {
    let recent: number[] = [];
    let t = 1_000_000;
    for (let i = 0; i < QA_LIMITS.perWindow; i++) {
      const r = checkAskRate(recent, t);
      expect(r.ok).toBe(true);
      if (r.ok) recent = r.recent;
      t += QA_LIMITS.minGapMs;
    }
    expect(checkAskRate(recent, t - QA_LIMITS.minGapMs + 1).ok).toBe(false);
    const capped = checkAskRate(recent, t);
    expect(capped.ok).toBe(false);
    expect(checkAskRate(recent, recent[0] + QA_LIMITS.windowMs).ok).toBe(true);
  });
});
