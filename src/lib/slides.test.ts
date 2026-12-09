import { expect, it } from "vite-plus/test";
import type { DeckItem } from "../../shared/protocol";
import { flatten, slideIndex } from "./slides";

it("shows a neighboring ready slide when the active deck item is unavailable", () => {
  const items: DeckItem[] = [
    { id: "intro", type: "image", name: "Intro", status: "ready", pages: 1 },
    { id: "upload", type: "pdf", name: "Upload", status: "uploading", pages: 1 },
    { id: "main", type: "pdf", name: "Main", status: "ready", pages: 3 },
    { id: "last", type: "pdf", name: "Last", status: "error", pages: 1 },
  ];
  const ready = flatten(items).filter(({ item }) => item.status === "ready");
  expect(slideIndex(ready, 1, 1)).toBe(1);
  expect(slideIndex(ready, 3, 1)).toBe(3);
  expect(slideIndex(ready, 2, 2)).toBe(2);
});
