import { isInkShape } from "../../shared/protocol";
import type { InkOp, InkPoint, InkShape, InkStroke, InkTool } from "../../shared/protocol";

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
export const INK_WIDTH: Record<InkTool, number> = {
  pen: 0.006,
  highlighter: 0.03,
  line: 0.006,
  arrow: 0.006,
  rect: 0.006,
  ellipse: 0.006,
};

/** SVG path for any stroke: freehand for pen and highlighter, a shape for the rest. */
export function inkPath(tool: InkTool, pts: InkPoint[], w: number, h: number): string {
  return isInkShape(tool) ? shapePath(tool, pts, w, h) : strokePath(pts, w, h);
}

/** A shape spans the stroke's first and last points (the drag's start and where it is now). */
function shapePath(tool: InkShape, pts: InkPoint[], w: number, h: number): string {
  if (!pts.length) return "";
  const x0 = pts[0][0] * w;
  const y0 = pts[0][1] * h;
  const x1 = pts[pts.length - 1][0] * w;
  const y1 = pts[pts.length - 1][1] * h;
  switch (tool) {
    case "rect":
      return `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
    case "ellipse": {
      const rx = Math.abs(x1 - x0) / 2;
      const ry = Math.abs(y1 - y0) / 2;
      if (!rx || !ry) return `M${x0} ${y0}L${x1} ${y1}`;
      const left = Math.min(x0, x1);
      const cy = (y0 + y1) / 2;
      return `M${left} ${cy}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`;
    }
    case "arrow": {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const line = `M${x0} ${y0}L${x1 + (len ? 0 : 0.01)} ${y1}`;
      if (!len) return line;
      const head = Math.min(len * 0.5, 0.04 * Math.min(w, h));
      const a = Math.atan2(y1 - y0, x1 - x0);
      const wing = (d: number) => `${x1 - head * Math.cos(a + d)} ${y1 - head * Math.sin(a + d)}`;
      return `${line}M${wing(0.45)}L${x1} ${y1}L${wing(-0.45)}`;
    }
    default:
      return `M${x0} ${y0}L${x1 + (x0 === x1 && y0 === y1 ? 0.01 : 0)} ${y1}`;
  }
}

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
