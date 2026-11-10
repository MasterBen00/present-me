import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

const MAX = 5;
type View = { s: number; x: number; y: number };
type Pt = { x: number; y: number };

interface Options {
  /** The fixed-size, overflow-hidden stage. */
  stageRef: RefObject<HTMLElement | null>;
  /** The element that gets transformed (slide + ink). */
  contentRef: RefObject<HTMLElement | null>;
  /** One finger/mouse drag pans (when zoomed), swipes and double-taps. Off while a tool owns it. */
  panWithOneFinger: boolean;
  onSwipe: (dir: 1 | -1) => void;
}

/**
 * Presenter-only zoom of the stage: pinch (two fingers) to zoom and pan in any tool, one-finger
 * drag to pan and double-tap to toggle zoom when no tool is active, Ctrl/trackpad-pinch wheel on
 * desktop. Viewers are unaffected: ink and laser stay in normalized slide coordinates.
 * The transform is applied directly to the DOM so gestures don't re-render the presenter view.
 */
export function useStageZoom({ stageRef, contentRef, panWithOneFinger, onSwipe }: Options) {
  const view = useRef<View>({ s: 1, x: 0, y: 0 });
  const [scale, setScale] = useState(1);
  const [gesture, setGesture] = useState(false);
  const ptrs = useRef(new Map<number, Pt>());
  const start = useRef<{ view: View; at: Pt; d: number; t: number; pinch: boolean } | null>(null);
  const lastTap = useRef<{ t: number; at: Pt } | null>(null);
  const opts = useRef({ panWithOneFinger, onSwipe });
  useEffect(() => {
    opts.current = { panWithOneFinger, onSwipe };
  });

  const apply = useCallback(
    (v: View) => {
      const st = stageRef.current;
      const c = contentRef.current;
      if (!st || !c) return;
      const W = st.clientWidth;
      const H = st.clientHeight;
      const s = Math.min(MAX, Math.max(1, v.s));
      const x = Math.min(0, Math.max(W * (1 - s), v.x));
      const y = Math.min(0, Math.max(H * (1 - s), v.y));
      view.current = { s, x, y };
      c.style.transform = s === 1 ? "" : `translate(${x}px, ${y}px) scale(${s})`;
      setScale(Math.round(s * 10) / 10);
    },
    [stageRef, contentRef],
  );

  /** Zoom to scale `s`, keeping the stage point (cx, cy) fixed. */
  const zoomAt = useCallback(
    (cx: number, cy: number, s: number) => {
      const v = view.current;
      const px = (cx - v.x) / v.s;
      const py = (cy - v.y) / v.s;
      apply({ s, x: cx - px * s, y: cy - py * s });
    },
    [apply],
  );

  const zoomBy = useCallback(
    (f: number) => {
      const st = stageRef.current;
      if (st) zoomAt(st.clientWidth / 2, st.clientHeight / 2, view.current.s * f);
    },
    [stageRef, zoomAt],
  );
  const reset = useCallback(() => apply({ s: 1, x: 0, y: 0 }), [apply]);

  const rel = (e: { clientX: number; clientY: number }): Pt => {
    const r = stageRef.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };
  const pair = () => {
    const [a, b] = [...ptrs.current.values()];
    return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    ptrs.current.set(e.pointerId, rel(e));
    const now = performance.now();
    if (e.pointerType === "touch" && ptrs.current.size === 2) {
      const { mid, d } = pair();
      start.current = { view: { ...view.current }, at: mid, d: d || 1, t: now, pinch: true };
      setGesture(true);
    } else if (ptrs.current.size === 1) {
      start.current = { view: { ...view.current }, at: rel(e), d: 0, t: now, pinch: false };
      if (e.pointerType === "mouse" && opts.current.panWithOneFinger && view.current.s > 1) {
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) return;
    if (e.pointerType === "mouse" && e.buttons === 0) return onPointerUp(e);
    const p = rel(e);
    ptrs.current.set(e.pointerId, p);
    const st = start.current;
    if (!st) return;
    if (st.pinch) {
      if (ptrs.current.size < 2) return;
      const { mid, d } = pair();
      const s = Math.min(MAX, Math.max(1, (st.view.s * d) / st.d));
      const px = (st.at.x - st.view.x) / st.view.s;
      const py = (st.at.y - st.view.y) / st.view.s;
      apply({ s, x: mid.x - px * s, y: mid.y - py * s });
    } else if (opts.current.panWithOneFinger && st.view.s > 1) {
      apply({ s: st.view.s, x: st.view.x + p.x - st.at.x, y: st.view.y + p.y - st.at.y });
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) return;
    const p = rel(e);
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size) return;
    const st = start.current;
    start.current = null;
    setGesture(false);
    if (!st || st.pinch || e.type !== "pointerup" || e.pointerType !== "touch") return;
    if (!opts.current.panWithOneFinger) return;
    const dx = p.x - st.at.x;
    const dy = p.y - st.at.y;
    const now = performance.now();
    if (view.current.s === 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      opts.current.onSwipe(dx < 0 ? 1 : -1);
    } else if (Math.hypot(dx, dy) < 10 && now - st.t < 300) {
      const lt = lastTap.current;
      if (lt && now - lt.t < 350 && Math.hypot(p.x - lt.at.x, p.y - lt.at.y) < 30) {
        lastTap.current = null;
        if (view.current.s > 1) reset();
        else zoomAt(p.x, p.y, 2.5);
      } else lastTap.current = { t: now, at: p };
    }
  };

  useEffect(() => {
    const st = stageRef.current;
    if (!st) return;
    // Trackpad pinch arrives as ctrl+wheel; plain wheel pans while zoomed.
    const onWheel = (e: WheelEvent) => {
      const v = view.current;
      if (e.ctrlKey) {
        e.preventDefault();
        const r = st.getBoundingClientRect();
        zoomAt(e.clientX - r.left, e.clientY - r.top, v.s * Math.exp(-e.deltaY * 0.01));
      } else if (v.s > 1) {
        e.preventDefault();
        apply({ s: v.s, x: v.x - e.deltaX, y: v.y - e.deltaY });
      }
    };
    // Belt and braces for iOS: never let a touch on the stage scroll or zoom the page.
    const onTouchMove = (e: TouchEvent) => e.preventDefault();
    let w = st.clientWidth;
    const ro = new ResizeObserver(() => {
      if (st.clientWidth !== w) {
        w = st.clientWidth;
        reset();
      }
    });
    st.addEventListener("wheel", onWheel, { passive: false });
    st.addEventListener("touchmove", onTouchMove, { passive: false });
    ro.observe(st);
    return () => {
      st.removeEventListener("wheel", onWheel);
      st.removeEventListener("touchmove", onTouchMove);
      ro.disconnect();
    };
  }, [stageRef, apply, zoomAt, reset]);

  return {
    scale,
    /** True while a two-finger gesture is in progress (ink should stand down). */
    gesture,
    zoomBy,
    reset,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
  };
}
