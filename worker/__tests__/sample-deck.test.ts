import { describe, expect, it } from "vite-plus/test";
import { sampleDeckItems, samplePoll, sampleSlidePath } from "../../shared/sample-deck";

describe("sample deck", () => {
  it("provides three ready images with allowlisted asset paths", () => {
    const items = sampleDeckItems();
    expect(items).toHaveLength(3);
    expect(new Set(items.map(({ id }) => id)).size).toBe(3);
    for (const item of items) {
      expect(item).toMatchObject({ type: "image", status: "ready", pages: 1 });
      const path = sampleSlidePath(item.id);
      expect(path).toMatch(/^\/demo\/v1\/[a-z]+\.svg$/);
    }
    expect(sampleSlidePath("sample-missing")).toBeUndefined();
  });

  it("starts with a launchable draft poll and zero votes", () => {
    const poll = samplePoll(1000);
    expect(poll.status).toBe("draft");
    expect(poll.options).toHaveLength(3);
    expect(poll.votes).toEqual([0, 0, 0]);
    expect(poll.showResults).toBe(false);
  });
});
