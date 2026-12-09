import type { DeckItem, InkStroke, Poll } from "./protocol";

export const SAMPLE_DECK_TITLE = "Present Me sample deck";
export const SAMPLE_DECK_TTL_MS = 60 * 60 * 1000;

const slides = [
  { id: "sample-welcome", name: "Welcome to Present Me", asset: "/demo/v1/welcome.svg" },
  { id: "sample-draw", name: "Draw on the live slide", asset: "/demo/v1/draw.svg" },
  { id: "sample-poll", name: "Run a live poll", asset: "/demo/v1/poll.svg" },
];

export function sampleDeckItems(): DeckItem[] {
  return slides.map(({ id, name }) => ({
    id,
    name,
    type: "image",
    status: "ready",
    pages: 1,
    contentType: "image/svg+xml",
  }));
}

export function sampleSlidePath(id: string): string | undefined {
  return slides.find((slide) => slide.id === id)?.asset;
}

export function samplePoll(createdAt: number): Poll {
  return {
    id: "sample-poll",
    question: "Which presenting tool would you use first?",
    options: ["Laser pointer", "Draw on the slide", "Live polls"],
    votes: [0, 0, 0],
    status: "draft",
    showResults: false,
    createdAt,
  };
}

/** Highlights the title in the opening slide to demonstrate shared ink on join. */
export function sampleAnnotation(): InkStroke {
  return {
    id: "sample-title-underline",
    tool: "line",
    color: "#facc15",
    pts: [
      [0.075, 0.64],
      [0.49, 0.64],
    ],
  };
}
