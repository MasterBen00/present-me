import { AnimatePresence } from "motion/react";
import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  INK_COLORS,
  INK_SHAPES,
  isInkShape,
  orientationOf,
  type ClientMessage,
  type InkOp,
  type InkShape,
  type InkStroke,
  type InkTool,
  type LiveState,
  type Poll,
  type QaState,
  type SessionMeta,
} from "../../shared/protocol";
import type { Notice } from "../lib/useSession";
import { AudiencePanel, type AudienceTab } from "./AudiencePanel";
import { flatten, slideIndex } from "../lib/slides";
import { useStageZoom } from "../lib/useStageZoom";
import type { Slide } from "../lib/slides";
import { Backdrop, glass, stageShadow } from "./Backdrop";
import { ConfirmDialog, type ConfirmOptions } from "./ConfirmDialog";
import { CopyButton } from "./CopyButton";
import {
  ArrowLeft,
  BarChart,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  Eye,
  Highlighter,
  Maximize,
  MessageCircle,
  Minimize,
  Pen,
  Pointer,
  ShapeArrow,
  ShapeEllipse,
  ShapeLine,
  ShapeRect,
  Shapes,
  Stop,
  Trash,
  Undo,
  Users,
  ZoomIn,
  ZoomOut,
} from "./icons";
import { InkLayer } from "./InkLayer";
import { SlideRenderer } from "./SlideRenderer";
import { ThemeToggle } from "./ThemeToggle";
import { BrandMark } from "./Brand";

interface Props {
  code: string;
  meta: SessionMeta;
  state: LiveState;
  viewers: number;
  connected: boolean;
  offset: number;
  ink: InkStroke[];
  drawInk: (op: InkOp) => void;
  send: (m: ClientMessage) => void;
  onEdit: () => void;
  onEnd: () => void;
  onDelete: () => void;
  onPdfPages: (itemId: string, pages: number) => void;
  polls: Poll[];
  activePollId: string | null;
  qa: QaState;
  notice: Notice | null;
}

type Tool = "none" | "pointer" | InkTool;

const fmtTime = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
};

const TYPE_LABEL = {
  pdf: "PDF",
  pptx: "PowerPoint",
  image: "Image",
  video: "Video",
  youtube: "YouTube",
  html: "Interactive",
  embed: "Website",
};
const SHAPE: Record<InkShape, { label: string; key: string; icon: typeof Shapes }> = {
  line: { label: "Line", key: "L", icon: ShapeLine },
  arrow: { label: "Arrow", key: "A", icon: ShapeArrow },
  rect: { label: "Rectangle", key: "R", icon: ShapeRect },
  ellipse: { label: "Ellipse", key: "O", icon: ShapeEllipse },
};
const COLOR_NAME: Record<string, string> = {
  "#ef4444": "Red",
  "#facc15": "Yellow",
  "#22c55e": "Green",
  "#3b82f6": "Blue",
  "#ffffff": "White",
};

function LazyThumb({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setSeen(true));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="h-full w-full">
      {seen ? children : null}
    </div>
  );
}

// Phones get 48px targets and 24px icons; tablet/desktop keep the compact dock.
const toolBtn =
  "inline-flex size-12 items-center [&>svg]:size-6 sm:size-10 sm:[&>svg]:size-4 justify-center rounded-full text-fg-2 hover:bg-surface-3 hover:text-fg disabled:opacity-30 disabled:hover:bg-transparent";
const toolOn =
  "!bg-gradient-to-br !from-brand-500 !to-signal-500 !text-white shadow-[0_8px_20px_-10px_rgb(124_108_255/0.9)]";
const pill =
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] text-fg-2";
const label = "font-mono text-[10px] tracking-widest text-muted uppercase";

/**
 * Presenter control screen.
 * Slide changes, tools and the filmstrip are instant: they're keyboard-driven and constant.
 * Only the rare confirm dialog animates.
 */
export function PresentView({
  code,
  meta,
  state,
  viewers,
  connected,
  offset,
  ink,
  drawInk,
  send,
  onEdit,
  onEnd,
  onDelete,
  onPdfPages,
  polls,
  activePollId,
  qa,
  notice,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [tool, setTool] = useState<Tool>("none");
  const [color, setColor] = useState<string>(INK_COLORS[0]);
  // The shape the Shapes button picks: the one used last.
  const [shape, setShape] = useState<InkShape>("rect");
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [fs, setFs] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<(ConfirmOptions & { run: () => void }) | null>(null);
  const [panel, setPanel] = useState<AudienceTab | null>(null);
  const pollLive = polls.some((p) => p.status === "live");
  const openQuestions = qa.questions.filter((q) => !q.answered && !q.hidden).length;
  const togglePanel = useCallback((t: AudienceTab) => setPanel((p) => (p === t ? null : t)), []);
  const lastPtr = useRef(0);
  const contentRef = useRef<HTMLDivElement>(null);

  const slides = useMemo<Slide[]>(
    () => flatten(meta.items).filter((s) => s.item.status === "ready"),
    [meta.items],
  );
  const cur = slides.length ? slideIndex(slides, state.itemIndex, state.page) : -1;
  const slide = cur >= 0 ? slides[cur] : undefined;
  const next = cur >= 0 ? slides[cur + 1] : undefined;
  const viewerLink = `${location.origin}/v/${code}`;
  const drawing = tool !== "none" && tool !== "pointer";
  const shaping = isInkShape(tool);
  const portrait = orientationOf(meta) === "portrait";

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));

  useEffect(() => {
    QRCode.toDataURL(viewerLink, { margin: 1, width: 240 }).then(setQr, () => setQr(null));
  }, [viewerLink]);

  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  // Keep the current slide visible in the list. Instant: it follows keyboard navigation.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${cur}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  }, [cur]);

  const go = useCallback(
    (i: number) => {
      const t = slides[Math.min(Math.max(0, i), slides.length - 1)];
      if (t) send({ t: "goto", itemIndex: t.itemIndex, page: t.page });
    },
    [slides, send],
  );

  const toggleFs = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen();
  }, []);

  const hidePointer = useCallback(() => send({ t: "pointer", hide: true }), [send]);
  const pickTool = useCallback(
    (t: Tool) => {
      const nextTool = tool === t ? "none" : t;
      if (tool === "pointer" && nextTool !== "pointer") hidePointer();
      setTool(nextTool);
    },
    [tool, hidePointer],
  );
  const zoom = useStageZoom({
    stageRef,
    contentRef,
    panWithOneFinger: tool === "none",
    onSwipe: (dir) => go(cur + dir),
  });
  const { reset: resetZoom, zoomBy } = zoom;
  /** Switches to a shape (never toggles off: the Shapes button does that). */
  const pickShape = useCallback(
    (s: InkShape) => {
      if (tool === "pointer") hidePointer();
      setShape(s);
      setTool(s);
    },
    [tool, hidePointer],
  );
  // A new slide starts unzoomed.
  useEffect(() => resetZoom(), [cur, resetZoom]);
  const toggleZoom = () => (zoom.scale > 1 ? resetZoom() : zoomBy(2));

  const undo = useCallback(() => ink.length && drawInk({ op: "undo" }), [ink.length, drawInk]);
  const clear = useCallback(() => ink.length && drawInk({ op: "clear" }), [ink.length, drawInk]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      switch (k) {
        case "ArrowRight":
        case "ArrowDown":
        case "PageDown":
        case " ":
          e.preventDefault();
          go(cur + 1);
          break;
        case "ArrowLeft":
        case "ArrowUp":
        case "PageUp":
          e.preventDefault();
          go(cur - 1);
          break;
        case "Home":
          e.preventDefault();
          go(0);
          break;
        case "End":
          e.preventDefault();
          go(slides.length - 1);
          break;
        case "f":
          toggleFs();
          break;
        case "v":
          togglePanel("polls");
          break;
        case "q":
          togglePanel("qa");
          break;
        case "p":
          pickTool("pointer");
          break;
        case "d":
          pickTool("pen");
          break;
        case "h":
          pickTool("highlighter");
          break;
        case "l":
          pickShape("line");
          break;
        case "a":
          pickShape("arrow");
          break;
        case "r":
          pickShape("rect");
          break;
        case "o":
          pickShape("ellipse");
          break;
        case "z":
          undo();
          break;
        case "c":
          clear();
          break;
        case "+":
        case "=":
          zoomBy(1.5);
          break;
        case "-":
          zoomBy(1 / 1.5);
          break;
        case "0":
          resetZoom();
          break;
        case "Escape":
          if (tool !== "none") pickTool(tool);
          else setPanel(null);
          break;
        default:
          if (drawing && /^[1-5]$/.test(k)) setColor(INK_COLORS[Number(k) - 1]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    go,
    cur,
    slides.length,
    toggleFs,
    pickTool,
    pickShape,
    undo,
    clear,
    tool,
    drawing,
    zoomBy,
    resetZoom,
    togglePanel,
  ]);

  const onStageMove = (e: React.PointerEvent) => {
    if (tool !== "pointer" || zoom.gesture) return;
    const t = performance.now();
    if (t - lastPtr.current < 33) return;
    lastPtr.current = t;
    // The zoomed content's box, so the laser lands on the same slide spot for viewers.
    const r = contentRef.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return;
    send({
      t: "pointer",
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    });
  };

  const askEnd = () =>
    setConfirm({
      title: "End the presentation?",
      body: meta.deleteOnEnd
        ? "Viewers will be disconnected and all content will be permanently deleted."
        : "Viewers will be disconnected. Content is kept until it expires.",
      confirmLabel: "End presentation",
      danger: meta.deleteOnEnd,
      run: onEnd,
    });
  const askDelete = () =>
    setConfirm({
      title: "Delete this presentation?",
      body: "All slides and files are removed now and viewers are disconnected. This can't be undone.",
      confirmLabel: "Delete now",
      danger: true,
      run: onDelete,
    });

  const counter = (
    <span className="min-w-14 text-center text-base text-fg-2 tabular-nums sm:text-sm">
      <span className="font-semibold text-fg">{slides.length ? cur + 1 : 0}</span> / {slides.length}
    </span>
  );

  const tools = (
    <>
      <button
        onClick={() => pickTool("pointer")}
        aria-pressed={tool === "pointer"}
        title="Laser pointer (P)"
        className={`${toolBtn} ${tool === "pointer" ? "!bg-rose-500 !text-white" : ""}`}
      >
        <Pointer />
      </button>
      <button
        onClick={() => pickTool("pen")}
        aria-pressed={tool === "pen"}
        title="Pen (D)"
        className={`${toolBtn} ${tool === "pen" ? toolOn : ""}`}
      >
        <Pen />
      </button>
      <button
        onClick={() => pickTool("highlighter")}
        aria-pressed={tool === "highlighter"}
        title="Highlighter (H)"
        className={`${toolBtn} ${tool === "highlighter" ? toolOn : ""}`}
      >
        <Highlighter />
      </button>
      <button
        onClick={() => (shaping ? pickTool(tool) : pickShape(shape))}
        aria-pressed={shaping}
        title="Shapes: line (L), arrow (A), rectangle (R), ellipse (O)"
        className={`${toolBtn} ${shaping ? toolOn : ""}`}
      >
        <Shapes />
      </button>
      {shaping && (
        <div
          className="flex items-center rounded-xl bg-surface-2 p-0.5"
          role="radiogroup"
          aria-label="Shape"
        >
          {INK_SHAPES.map((s) => {
            const { label: name, key, icon: ShapeIcon } = SHAPE[s];
            return (
              <button
                key={s}
                role="radio"
                aria-checked={tool === s}
                aria-label={`${name} (${key})`}
                title={`${name} (${key})`}
                onClick={() => pickShape(s)}
                className={`inline-flex size-11 items-center justify-center rounded-lg text-fg-2 hover:text-fg sm:size-9 [&>svg]:size-5 sm:[&>svg]:size-4 ${
                  tool === s ? "bg-surface-4 !text-fg" : ""
                }`}
              >
                <ShapeIcon />
              </button>
            );
          })}
        </div>
      )}
      {drawing && (
        <div
          className="flex items-center gap-2.5 px-1.5 sm:gap-1.5 sm:px-1"
          role="radiogroup"
          aria-label="Ink color"
        >
          {INK_COLORS.map((c, i) => (
            <button
              key={c}
              role="radio"
              aria-checked={color === c}
              aria-label={`${COLOR_NAME[c]} (${i + 1})`}
              title={`${COLOR_NAME[c]} (${i + 1})`}
              onClick={() => setColor(c)}
              className={`size-8 rounded-full sm:size-6 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.25)] ${
                color === c ? "ring-2 ring-white ring-offset-2 ring-offset-slate-900" : ""
              }`}
              style={{ background: c }}
            />
          ))}
        </div>
      )}
      <button
        onClick={toggleZoom}
        aria-pressed={zoom.scale > 1}
        title={zoom.scale > 1 ? "Reset zoom (0)" : "Zoom in (+). Pinch to zoom, two fingers to pan"}
        className={`${toolBtn} ${zoom.scale > 1 ? toolOn : ""}`}
      >
        {zoom.scale > 1 ? <ZoomOut /> : <ZoomIn />}
      </button>
      <button onClick={undo} disabled={!ink.length} title="Undo (Z)" className={toolBtn}>
        <Undo />
      </button>
      <button onClick={clear} disabled={!ink.length} title="Clear drawings (C)" className={toolBtn}>
        <Eraser />
      </button>
    </>
  );

  return (
    <div ref={rootRef} className="relative flex h-full flex-col overflow-hidden bg-page text-fg-2">
      <Backdrop />

      {/* ── Top bar ─────────────────────────────────────────── */}
      <header
        className={`relative z-10 mx-2 mt-2 flex items-center gap-1.5 rounded-full p-1.5 sm:mx-5 sm:mt-4 sm:gap-2 ${glass}`}
      >
        <button onClick={onEdit} className={`${toolBtn} w-auto gap-1.5 px-3 text-sm sm:w-auto`}>
          <ArrowLeft />
          <span className="hidden sm:inline">Edit deck</span>
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <BrandMark className="hidden size-8 sm:inline-flex" />
          <p className="truncate font-display font-bold text-fg">{meta.title}</p>
        </div>
        <div className="hidden items-center divide-x divide-line rounded-full bg-surface-2 py-0.5 shadow-[0_0_0_1px_var(--line)] md:flex">
          <span className={pill}>
            <span
              className={`size-1.5 rounded-full ${connected ? "animate-pulse bg-rose-500" : "bg-amber-400"}`}
            />
            {connected ? "Live" : "Reconnecting"}
          </span>
          <span className={pill} title="Viewers watching">
            <Users className="size-3.5" />
            <span className="tabular-nums">{viewers}</span>
          </span>
          <button
            onClick={() => {
              setStartedAt(Date.now());
              setNow(Date.now());
            }}
            className={`${pill} rounded-none hover:text-fg`}
            title="Elapsed time (click to reset)"
          >
            <Clock className="size-3.5" />
            <span className="font-mono tabular-nums">{fmtTime(elapsed)}</span>
          </button>
        </div>
        <button
          onClick={() => togglePanel("polls")}
          aria-pressed={panel === "polls"}
          title="Polls (V)"
          className={`${toolBtn} relative ${panel === "polls" ? toolOn : ""}`}
        >
          <BarChart />
          {pollLive && (
            <span className="absolute top-2 right-2 size-2 animate-pulse rounded-full bg-rose-500 ring-2 ring-[var(--page)] sm:top-1.5 sm:right-1.5" />
          )}
        </button>
        <button
          onClick={() => togglePanel("qa")}
          aria-pressed={panel === "qa"}
          title="Audience Q&A (Q)"
          className={`${toolBtn} relative ${panel === "qa" ? toolOn : ""}`}
        >
          <MessageCircle />
          {openQuestions > 0 && (
            <span className="absolute top-0.5 right-0 min-w-4 rounded-full bg-brand-500 px-1 font-mono text-[10px] leading-4 text-white tabular-nums sm:-top-0.5 sm:-right-0.5">
              {openQuestions > 99 ? "99+" : openQuestions}
            </span>
          )}
        </button>
        <ThemeToggle className="max-sm:hidden" />
        <button onClick={toggleFs} title="Full screen (F)" className={`${toolBtn} max-sm:hidden`}>
          {fs ? <Minimize /> : <Maximize />}
        </button>
        <button
          onClick={askDelete}
          title="Delete presentation"
          className={`${toolBtn} hover:!text-danger`}
        >
          <Trash />
        </button>
        <button
          onClick={askEnd}
          className="inline-flex h-12 items-center gap-1.5 rounded-full bg-rose-600 px-5 text-base font-semibold text-white shadow-[0_8px_24px_-10px_rgba(225,29,72,0.8)] hover:bg-rose-500 sm:h-10 sm:px-4 sm:text-sm"
        >
          <Stop className="size-4 sm:size-3.5" />
          End
        </button>
      </header>

      {/* ── Stage column + rail ─────────────────────────────── */}
      {meta.sampleDeck && (
        <div className="relative z-10 mx-2 mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-surface-1 px-4 py-2 sm:mx-5">
          <p className="flex-1 text-sm text-muted">
            Open the viewer in another tab to watch your slides sync.
          </p>
          <a
            href={viewerLink}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl bg-surface-2 px-3 text-sm font-semibold text-fg hover:bg-surface-3"
          >
            <Eye className="size-4" />
            Open viewer
          </a>
        </div>
      )}
      <div className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 py-3 sm:p-5 lg:flex-row lg:overflow-hidden">
        <section className="flex min-h-0 flex-col gap-3 max-lg:shrink-0 lg:flex-1">
          {/* Fixed-shape stage fitted to the space, so ink and pointer line up with every viewer.
              A portrait stage is height-bound, so on phones it gets a fixed share of the screen. */}
          <div
            className={`flex items-center justify-center sm:min-h-[16rem] sm:flex-1 sm:[container-type:size] ${
              portrait ? "h-[55dvh] [container-type:size] sm:h-auto" : ""
            }`}
          >
            <div
              ref={stageRef}
              data-theme="dark"
              {...zoom.handlers}
              onPointerMove={(e) => {
                zoom.handlers.onPointerMove(e);
                onStageMove(e);
              }}
              onPointerLeave={() => tool === "pointer" && hidePointer()}
              // touch-none: the stage owns every touch (draw, laser, swipe, pinch-zoom).
              className={`relative touch-none overflow-hidden rounded-xl bg-black select-none sm:rounded-2xl ${
                portrait
                  ? "aspect-[9/16] w-[min(100cqw,calc(100cqh*9/16))]"
                  : "aspect-video w-full sm:w-[min(100cqw,calc(100cqh*16/9))]"
              } ${stageShadow} ${
                tool === "pointer"
                  ? "cursor-crosshair"
                  : tool === "none" && zoom.scale > 1
                    ? "cursor-grab active:cursor-grabbing"
                    : ""
              }`}
            >
              {/* Zoom transforms this layer; slide and ink scale together so marks stay put. */}
              <div ref={contentRef} className="absolute inset-0 origin-top-left">
                {slide ? (
                  <SlideRenderer
                    key={slide.item.id}
                    code={code}
                    item={slide.item}
                    page={slide.page}
                    role="presenter"
                    offset={offset}
                    onMedia={(playing, time) => send({ t: "media", playing, time })}
                    onPdfPages={(n) => onPdfPages(slide.item.id, n)}
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-2 text-muted">
                    <p>Nothing to present yet.</p>
                    <button onClick={onEdit} className="text-sm text-accent hover:underline">
                      Add slides
                    </button>
                  </div>
                )}
                <InkLayer
                  strokes={ink}
                  draw={drawing ? { tool: tool as InkTool, color, onOp: drawInk } : null}
                  paused={zoom.gesture}
                  portrait={portrait}
                />
              </div>
              {zoom.scale > 1 && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute top-2 left-2 z-10 flex items-center gap-1 rounded-full bg-black/70 py-1 pr-1 pl-3 text-sm text-white shadow-[0_0_0_1px_rgba(255,255,255,0.15)] backdrop-blur"
                >
                  <span className="tabular-nums">{zoom.scale.toFixed(1)}×</span>
                  <button
                    onClick={resetZoom}
                    className="rounded-full px-2.5 py-1 font-medium hover:bg-white/20 active:bg-white/25"
                  >
                    Reset
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Control dock (tablet/desktop). */}
          <div className="hidden justify-center sm:flex">
            <div className={`flex items-center gap-1 rounded-full p-1.5 ${glass}`}>
              <button
                onClick={() => go(cur - 1)}
                disabled={cur <= 0}
                aria-label="Previous slide"
                className={toolBtn}
              >
                <ChevronLeft className="size-5" />
              </button>
              {counter}
              <button
                onClick={() => go(cur + 1)}
                disabled={cur < 0 || cur >= slides.length - 1}
                aria-label="Next slide"
                className={`${toolBtn} bg-gradient-to-br from-brand-500 to-signal-500 text-white hover:!bg-transparent hover:brightness-110 disabled:bg-none`}
              >
                <ChevronRight className="size-5" />
              </button>
              <span className="mx-1.5 h-6 w-px bg-surface-3" />
              {tools}
            </div>
          </div>
        </section>

        {/* ── Rail ───────────────────────────────────────── */}
        <aside className="flex min-h-0 flex-col gap-4 max-lg:shrink-0 lg:w-80 lg:shrink-0">
          <section className={`hidden rounded-3xl p-3 lg:block ${glass}`}>
            <p className={`${label} mb-2 px-1`}>Up next</p>
            <button
              onClick={() => go(cur + 1)}
              disabled={!next}
              data-theme="dark"
              className={`mx-auto block overflow-hidden rounded-xl bg-black shadow-[0_0_0_1px_var(--line)] hover:shadow-[0_0_0_2px_var(--color-brand-400)] disabled:cursor-default disabled:hover:shadow-[0_0_0_1px_var(--line)] ${
                portrait ? "aspect-[9/16] w-28" : "aspect-video w-full"
              }`}
              aria-label="Go to next slide"
            >
              {next ? (
                <SlideRenderer code={code} item={next.item} page={next.page} role="viewer" thumb />
              ) : (
                <span className="flex h-full items-center justify-center text-sm text-subtle">
                  End of deck
                </span>
              )}
            </button>
          </section>

          <section
            className={`flex min-h-0 flex-col rounded-3xl p-3 max-lg:shrink-0 lg:flex-1 ${glass}`}
          >
            <p className={`${label} mb-2 px-1`}>Slides</p>
            <div
              ref={listRef}
              className="flex gap-2 overflow-x-auto pb-1 lg:min-h-0 lg:flex-col lg:overflow-x-visible lg:overflow-y-auto lg:pb-0 [scrollbar-width:thin]"
            >
              {slides.map((s, i) => (
                <button
                  key={`${s.item.id}:${s.page}`}
                  data-index={i}
                  onClick={() => go(i)}
                  aria-current={i === cur ? "true" : undefined}
                  aria-label={`Slide ${i + 1}: ${s.item.name}`}
                  className={`flex shrink-0 items-center gap-3 rounded-2xl p-1.5 text-left lg:w-full ${
                    i === cur
                      ? "bg-gradient-to-r from-brand-500/20 to-signal-500/10 shadow-[0_0_0_1.5px_var(--color-brand-400)]"
                      : "hover:bg-surface-2"
                  }`}
                >
                  <span
                    data-theme="dark"
                    className={`relative h-16 shrink-0 overflow-hidden rounded-lg bg-black sm:h-14 ${
                      portrait ? "w-9 sm:w-8" : "w-28 sm:w-24"
                    }`}
                  >
                    <LazyThumb>
                      <SlideRenderer code={code} item={s.item} page={s.page} role="viewer" thumb />
                    </LazyThumb>
                    <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-xs sm:text-[10px] text-slate-100 tabular-nums lg:hidden">
                      {i + 1}
                    </span>
                  </span>
                  <span className="hidden min-w-0 lg:block">
                    <span className="block text-xs text-muted tabular-nums">
                      {i + 1} · {TYPE_LABEL[s.item.type]}
                    </span>
                    <span className="block truncate text-sm text-fg-2">
                      {s.item.name}
                      {s.item.pages > 1 ? ` · p${s.page}` : ""}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className={`flex items-center gap-4 rounded-3xl p-4 ${glass}`}>
            {qr && (
              <img
                src={qr}
                alt="QR code to join as a viewer"
                className="hidden size-24 shrink-0 rounded-lg bg-white p-1 lg:block"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className={label}>Join at code</p>
              <p className="mt-1.5 flex gap-1" aria-label={`Code ${code}`}>
                {code.split("").map((ch, i) => (
                  <span
                    key={i}
                    className="flex h-9 w-7 items-center justify-center rounded-lg bg-surface-2 font-mono text-lg font-bold text-fg shadow-[0_0_0_1px_var(--line-2)]"
                  >
                    {ch}
                  </span>
                ))}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <CopyButton text={viewerLink} label="Link" />
                <CopyButton text={code} label="Code" />
              </div>
            </div>
          </section>

          <p className="hidden flex-wrap gap-x-3 gap-y-1 px-1 text-[11px] text-subtle lg:flex">
            <span>
              <Kbd>←</Kbd>
              <Kbd>→</Kbd> slides
            </span>
            <span>
              <Kbd>P</Kbd> laser
            </span>
            <span>
              <Kbd>D</Kbd> pen
            </span>
            <span>
              <Kbd>H</Kbd> highlight
            </span>
            <span>
              <Kbd>L</Kbd>
              <Kbd>A</Kbd>
              <Kbd>R</Kbd>
              <Kbd>O</Kbd> shapes
            </span>
            <span>
              <Kbd>1–5</Kbd> color
            </span>
            <span>
              <Kbd>+</Kbd>
              <Kbd>−</Kbd> zoom
            </span>
            <span>
              <Kbd>Z</Kbd> undo
            </span>
            <span>
              <Kbd>C</Kbd> clear
            </span>
            <span>
              <Kbd>V</Kbd> polls
            </span>
            <span>
              <Kbd>Q</Kbd> Q&amp;A
            </span>
          </p>
        </aside>
      </div>

      {/* Phone remote: pinned to the bottom so it's always under the thumb. */}
      <footer
        className={`relative z-10 space-y-2 rounded-t-3xl px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:hidden ${glass}`}
      >
        <div className="flex flex-wrap items-center justify-center gap-1">{tools}</div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <button
            onClick={() => go(cur - 1)}
            disabled={cur <= 0}
            aria-label="Previous slide"
            className="flex h-18 items-center justify-center gap-1 rounded-3xl bg-surface-2 text-lg font-semibold active:scale-[0.97] active:bg-surface-3 disabled:opacity-30"
          >
            <ChevronLeft className="size-7" /> Prev
          </button>
          {counter}
          <button
            onClick={() => go(cur + 1)}
            disabled={cur < 0 || cur >= slides.length - 1}
            aria-label="Next slide"
            className="flex h-18 items-center justify-center gap-1 rounded-3xl bg-gradient-to-r from-brand-500 via-[#5b8cff] to-signal-500 text-lg font-semibold text-white shadow-[0_12px_32px_-12px_rgb(124_108_255/0.9)] active:scale-[0.97] disabled:opacity-30"
          >
            Next <ChevronRight className="size-7" />
          </button>
        </div>
      </footer>

      <AnimatePresence>
        {panel && (
          <AudiencePanel
            key="audience"
            tab={panel}
            setTab={setPanel}
            onClose={() => setPanel(null)}
            polls={polls}
            activePollId={activePollId}
            qa={qa}
            notice={notice}
            send={send}
          />
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={!!confirm}
        options={confirm}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const run = confirm?.run;
          setConfirm(null);
          run?.();
        }}
      />
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="mr-0.5 rounded border border-line-2 bg-surface-1 px-1 py-px font-mono text-[10px] text-fg-2">
      {children}
    </kbd>
  );
}
