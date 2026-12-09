import { describe, expect, it } from "vite-plus/test";
import {
  sampleAnnotation,
  sampleDeckItems,
  samplePoll,
  sampleSlidePath,
} from "../../shared/sample-deck";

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

  it("gives each sample room its own visible, normalized annotation", () => {
    const first = sampleAnnotation();
    expect(first).toMatchObject({ tool: "line" });
    expect(first.pts).toHaveLength(2);
    expect(first.pts[1]![0]).toBeGreaterThan(first.pts[0]![0]);
    expect(first.pts.flat().every((value) => value > 0 && value < 1)).toBe(true);
    first.pts[0]![0] = 0;
    expect(sampleAnnotation().pts[0]![0]).toBeGreaterThan(0);
  });
});
