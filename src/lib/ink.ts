import type { InkOp, InkPoint, InkStroke, InkTool } from "../../shared/protocol";

/** Pure reducer shared by the presenter (local echo) and viewers (server relay). */
export function applyInk(strokes: InkStroke[], op: InkOp): InkStroke[] {
  switch (op.op) {
    case "add":
      return strokes.some((s) => s.id === op.stroke.id) ? strokes : [...strokes, op.stroke];
    case "pts":
      return strokes.map((s) => (s.id === op.id ? { ...s, pts: [...s.pts, ...op.pts] } : s));
    case "undo":
      return strokes.slice(0, -1);
    case "clear":
      return [];
  }
}

/** Stroke width as a fraction of the stage height, so ink scales with every screen. */
export const INK_WIDTH: Record<InkTool, number> = { pen: 0.006, highlighter: 0.03 };

/** Smooth SVG path through the points (quadratic curves through midpoints). Coordinates in px. */
export function strokePath(pts: InkPoint[], w: number, h: number): string {
  if (!pts.length) return "";
  const P = pts.map(([x, y]) => [x * w, y * h] as const);
  if (P.length === 1) {
    const [x, y] = P[0];
    return `M${x} ${y}L${x + 0.01} ${y}`;
  }
  let d = `M${P[0][0]} ${P[0][1]}`;
  for (let i = 1; i < P.length - 1; i++) {
    const [x, y] = P[i];
    const [nx, ny] = P[i + 1];
    d += `Q${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`;
  }
  const [lx, ly] = P[P.length - 1];
  return `${d}L${lx} ${ly}`;
}
