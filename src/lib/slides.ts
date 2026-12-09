import type { DeckItem } from "../../shared/protocol";

export interface Slide {
  itemIndex: number;
  page: number;
  item: DeckItem;
}

export function flatten(items: DeckItem[]): Slide[] {
  const out: Slide[] = [];
  items.forEach((item, itemIndex) => {
    const n = item.type === "pdf" || item.type === "pptx" ? Math.max(1, item.pages) : 1;
    for (let page = 1; page <= n; page++) out.push({ itemIndex, page, item });
  });
  return out;
}

export function slideIndex(slides: Slide[], itemIndex: number, page: number): number {
  const i = slides.findIndex((s) => s.itemIndex === itemIndex && s.page === page);
  if (i >= 0) return i;
  const next = slides.findIndex((s) => s.itemIndex >= itemIndex);
  return next >= 0 ? next : Math.max(0, slides.length - 1);
}
