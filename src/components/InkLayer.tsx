import { useEffect, useRef, useState } from "react";
import {
  INK_LIMITS,
  type InkOp,
  type InkPoint,
  type InkStroke,
  type InkTool,
} from "../../shared/protocol";
import { INK_WIDTH, inkPath } from "../lib/ink";

interface Props {
  strokes: InkStroke[];
  /** Presenter only: when set, the layer captures pointer input and draws. */
  draw?: { tool: InkTool; color: string; onOp: (op: InkOp) => void } | null;
  /** A two-finger gesture (pinch/pan) is in progress: drop or finish the current stroke. */
  paused?: boolean;
  /** The stage is 9:16 instead of 16:9. */
  portrait?: boolean;
}

const SEND_MS = 33; // ~30 messages/s while drawing
const MIN_STEP = 0.0015; // skip points closer than this (normalized)

// The stage has a fixed shape (16:9, or 9:16 in portrait), so the SVG uses a matching fixed
// coordinate space and scales with it.
const LONG = 1600;
const SHORT = 900;

const newId = () => Math.random().toString(36).slice(2, 12);

/**
 * Marker overlay covering the stage. Coordinates are normalized so ink lines up on every
 * screen. Strokes appear as they're drawn; no animation (drawing is direct manipulation).
 */
export function InkLayer({ strokes, draw, paused = false, portrait = false }: Props) {
  const VW = portrait ? SHORT : LONG;
  const VH = portrait ? LONG : SHORT;
  const boxRef = useRef<HTMLDivElement>(null);
  // In-progress stroke: points drawn locally but not yet flushed to the server.
  // `pointer` is the finger/pen that owns the stroke; other touches (a second finger, a palm)
  // must never add points to it or end it.
  const active = useRef<{
    id: string;
    pointer: number;
    t: number;
    buf: InkPoint[];
    last: InkPoint;
  } | null>(null);
  const [draft, setDraft] = useState<{ id: string; pts: InkPoint[] } | null>(null);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
  });

  useEffect(() => () => clearInterval(timer.current), []);

  const flush = () => {
    const a = active.current;
    const d = drawRef.current;
    if (!a || !d || !a.buf.length) return;
    while (a.buf.length) {
      d.onOp({ op: "pts", id: a.id, pts: a.buf.splice(0, INK_LIMITS.pointsPerMessage) });
    }
    setDraft({ id: a.id, pts: [] });
  };

  const toPoint = (e: React.PointerEvent): InkPoint | null => {
    const r = boxRef.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return null;
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    return [Math.round(x * 10_000) / 10_000, Math.round(y * 10_000) / 10_000];
  };

  /** A pinch began mid-stroke: a stroke this young was the pinch's first finger, so drop it. */
  const abort = () => {
    const a = active.current;
    if (!a) return;
    clearInterval(timer.current);
    if (performance.now() - a.t < 350) drawRef.current?.onOp({ op: "undo" });
    else flush();
    active.current = null;
    setDraft(null);
  };

  const onDown = (e: React.PointerEvent) => {
    if (!draw || e.button > 0 || !e.isPrimary || paused || active.current) return;
    const p = toPoint(e);
    if (!p) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const id = newId();
    active.current = { id, pointer: e.pointerId, t: performance.now(), buf: [], last: p };
    draw.onOp({ op: "add", stroke: { id, tool: draw.tool, color: draw.color, pts: [p] } });
    setDraft({ id, pts: [] });
    clearInterval(timer.current);
    timer.current = setInterval(flush, SEND_MS);
  };

  const onMove = (e: React.PointerEvent) => {
    const a = active.current;
    if (!a || e.pointerId !== a.pointer) return;
    if (paused) return abort();
    // Coalesced events give smooth lines on fast strokes and pens.
    const coalesced = e.nativeEvent.getCoalescedEvents?.();
    const events = coalesced?.length ? coalesced : [e.nativeEvent];
    let added = false;
    for (const ev of events) {
      const p = toPoint(ev as unknown as React.PointerEvent);
      if (!p) continue;
      if (Math.hypot(p[0] - a.last[0], p[1] - a.last[1]) < MIN_STEP) continue;
      a.buf.push(p);
      a.last = p;
      added = true;
    }
    if (added) setDraft({ id: a.id, pts: [...a.buf] });
  };

  const onUp = (e: React.PointerEvent) => {
    const a = active.current;
    if (!a || e.pointerId !== a.pointer) return;
    if (paused) return abort();
    clearInterval(timer.current);
    flush();
    active.current = null;
    setDraft(null);
  };

  return (
    <div
      ref={boxRef}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onLostPointerCapture={onUp}
      onContextMenu={draw ? (e) => e.preventDefault() : undefined}
      className={`absolute inset-0 ${
        draw
          ? "cursor-crosshair touch-none select-none [-webkit-touch-callout:none]"
          : "pointer-events-none"
      }`}
    >
      <svg
        viewBox={`0 0 ${VW} ${VH}`}
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full overflow-visible"
      >
        {strokes.map((s) => {
          const pts = draft && draft.id === s.id ? [...s.pts, ...draft.pts] : s.pts;
          const hl = s.tool === "highlighter";
          return (
            <path
              key={s.id}
              d={inkPath(s.tool, pts, VW, VH)}
              fill="none"
              stroke={s.color}
              strokeWidth={INK_WIDTH[s.tool] * SHORT}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={hl ? 0.35 : 1}
            />
          );
        })}
      </svg>
    </div>
  );
}
