import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClientMessage, LiveState, SessionMeta } from "../../shared/protocol";
import { flatten, slideIndex } from "../lib/slides";
import type { Slide } from "../lib/slides";
import { ConfirmDialog, type ConfirmOptions } from "./ConfirmDialog";
import { CopyButton } from "./CopyButton";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Maximize,
  Minimize,
  Pointer,
  Stop,
  Trash,
  Users,
} from "./icons";
import { SlideRenderer } from "./SlideRenderer";

interface Props {
  code: string;
  meta: SessionMeta;
  state: LiveState;
  viewers: number;
  connected: boolean;
  offset: number;
  send: (m: ClientMessage) => void;
  onEdit: () => void;
  onEnd: () => void;
  onDelete: () => void;
  onPdfPages: (itemId: string, pages: number) => void;
}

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

// Shared styles.
const iconBtn =
  "inline-flex size-9 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent";
const pill = "inline-flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 text-xs";
const panel = "rounded-2xl bg-white/[0.03] p-4 shadow-[0_0_0_1px_rgba(255,255,255,0.06)]";

/**
 * Presenter control screen.
 * Motion is deliberately absent here: slide changes are keyboard-driven and happen constantly,
 * so they are instant. Only the rare confirm dialog animates.
 */
export function PresentView({
  code,
  meta,
  state,
  viewers,
  connected,
  offset,
  send,
  onEdit,
  onEnd,
  onDelete,
  onPdfPages,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const slideBoxRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const [pointerOn, setPointerOn] = useState(false);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [fs, setFs] = useState(false);
  const [confirm, setConfirm] = useState<(ConfirmOptions & { run: () => void }) | null>(null);
  const lastPtr = useRef(0);

  const slides = useMemo<Slide[]>(
    () => flatten(meta.items).filter((s) => s.item.status === "ready"),
    [meta.items],
  );
  const cur = slides.length ? slideIndex(slides, state.itemIndex, state.page) : -1;
  const slide = cur >= 0 ? slides[cur] : undefined;
  const next = cur >= 0 ? slides[cur + 1] : undefined;
  const viewerLink = `${location.origin}/v/${code}`;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));

  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  // Keep the active thumbnail in view. Instant: this follows keyboard navigation.
  useEffect(() => {
    const el = stripRef.current?.querySelector<HTMLElement>(`[data-index="${cur}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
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
  const togglePointer = useCallback(() => {
    if (pointerOn) hidePointer();
    setPointerOn(!pointerOn);
  }, [pointerOn, hidePointer]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      switch (e.key) {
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
        case "F":
          toggleFs();
          break;
        case "p":
        case "P":
          togglePointer();
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, cur, slides.length, toggleFs, togglePointer]);

  const onMove = (e: React.MouseEvent) => {
    if (!pointerOn) return;
    const t = performance.now();
    if (t - lastPtr.current < 33) return;
    lastPtr.current = t;
    const r = slideBoxRef.current?.getBoundingClientRect();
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

  const progress = slides.length ? (cur + 1) / slides.length : 0;

  return (
    <div ref={rootRef} className="flex h-full flex-col bg-[#060912] text-slate-200">
      {/* ── Top bar ─────────────────────────────────────────── */}
      <header className="flex items-center gap-2 px-3 py-2 sm:gap-3">
        <button onClick={onEdit} className={`${iconBtn} w-auto gap-1.5 px-2.5 text-sm`}>
          <ArrowLeft />
          <span className="hidden sm:inline">Edit deck</span>
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white">{meta.title}</p>
        </div>

        <div className="hidden items-center gap-1.5 md:flex">
          <span className={pill} title={connected ? "Connected" : "Reconnecting"}>
            <span
              className={`size-1.5 rounded-full ${connected ? "bg-emerald-400" : "bg-amber-400"}`}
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
            className={`${pill} hover:bg-white/10`}
            title="Elapsed time (click to reset)"
          >
            <Clock className="size-3.5" />
            <span className="font-mono tabular-nums">{fmtTime(elapsed)}</span>
          </button>
        </div>

        <div className="mx-1 hidden h-5 w-px bg-white/10 sm:block" />

        <button
          onClick={togglePointer}
          aria-pressed={pointerOn}
          title="Laser pointer (P)"
          className={`${iconBtn} ${pointerOn ? "!bg-rose-500/20 !text-rose-300" : ""}`}
        >
          <Pointer />
        </button>
        <button onClick={toggleFs} title="Full screen (F)" className={iconBtn}>
          {fs ? <Minimize /> : <Maximize />}
        </button>
        <button
          onClick={askDelete}
          title="Delete presentation"
          className={`${iconBtn} hover:!text-rose-400`}
        >
          <Trash />
        </button>
        <button
          onClick={askEnd}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-sm font-medium text-white hover:bg-rose-500"
        >
          <Stop className="size-3.5" />
          End
        </button>
      </header>

      {/* Deck progress. Instant, like the slide change it reflects. */}
      <div className="h-0.5 bg-white/5">
        <div
          className="h-full origin-left bg-indigo-400"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>

      {/* ── Stage + sidebar ─────────────────────────────────── */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-3 sm:p-4 lg:flex-row">
        <div
          ref={slideBoxRef}
          onMouseMove={onMove}
          onMouseLeave={() => pointerOn && hidePointer()}
          className={`relative min-h-0 flex-1 overflow-hidden rounded-2xl bg-black shadow-[0_0_0_1px_rgba(255,255,255,0.08)] ${
            pointerOn ? "cursor-crosshair" : ""
          }`}
        >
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
            <div className="flex h-full flex-col items-center justify-center gap-2 text-slate-400">
              <p>Nothing to present yet.</p>
              <button onClick={onEdit} className="text-sm text-indigo-300 hover:underline">
                Add slides
              </button>
            </div>
          )}
        </div>

        <aside className="hidden w-72 shrink-0 flex-col gap-3 overflow-y-auto lg:flex">
          <section className={panel}>
            <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Now</p>
            <p className="mt-1 text-3xl font-semibold text-white tabular-nums">
              {slides.length ? cur + 1 : 0}
              <span className="text-base font-normal text-slate-500"> / {slides.length}</span>
            </p>
            {slide && (
              <p className="mt-1 truncate text-sm text-slate-400">
                {TYPE_LABEL[slide.item.type]} · {slide.item.name}
              </p>
            )}
          </section>

          <section className={panel}>
            <p className="mb-2 text-xs font-medium tracking-wide text-slate-500 uppercase">
              Up next
            </p>
            <button
              onClick={() => go(cur + 1)}
              disabled={!next}
              className="block aspect-video w-full overflow-hidden rounded-lg bg-black shadow-[0_0_0_1px_rgba(255,255,255,0.08)] hover:shadow-[0_0_0_1px_rgba(129,140,248,0.6)] disabled:cursor-default disabled:hover:shadow-[0_0_0_1px_rgba(255,255,255,0.08)]"
              aria-label="Go to next slide"
            >
              {next ? (
                <SlideRenderer code={code} item={next.item} page={next.page} role="viewer" thumb />
              ) : (
                <span className="flex h-full items-center justify-center text-sm text-slate-500">
                  End of deck
                </span>
              )}
            </button>
          </section>

          <section className={panel}>
            <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
              Audience code
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tracking-[0.2em] text-white">
              {code}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <CopyButton text={viewerLink} label="Link" />
              <CopyButton text={code} label="Code" />
            </div>
          </section>

          <section className="mt-auto px-1 text-xs text-slate-500">
            <p className="flex flex-wrap gap-x-3 gap-y-1">
              <span>
                <Kbd>←</Kbd> <Kbd>→</Kbd> navigate
              </span>
              <span>
                <Kbd>F</Kbd> full screen
              </span>
              <span>
                <Kbd>P</Kbd> pointer
              </span>
            </p>
          </section>
        </aside>
      </div>

      {/* ── Filmstrip ───────────────────────────────────────── */}
      <footer className="flex items-center gap-2 px-3 pb-3 sm:px-4">
        <button
          onClick={() => go(cur - 1)}
          disabled={cur <= 0}
          aria-label="Previous slide"
          className={`${iconBtn} size-10 bg-white/5`}
        >
          <ChevronLeft className="size-5" />
        </button>
        <div
          ref={stripRef}
          className="flex min-w-0 flex-1 gap-2 overflow-x-auto px-0.5 py-1.5 [scrollbar-width:thin]"
        >
          {slides.map((s, i) => (
            <button
              key={`${s.item.id}:${s.page}`}
              data-index={i}
              onClick={() => go(i)}
              aria-label={`Slide ${i + 1}`}
              aria-current={i === cur ? "true" : undefined}
              className={`relative h-14 w-24 shrink-0 overflow-hidden rounded-md bg-black sm:h-16 sm:w-28 ${
                i === cur
                  ? "shadow-[0_0_0_2px_rgb(129,140,248)]"
                  : "opacity-60 shadow-[0_0_0_1px_rgba(255,255,255,0.08)] hover:opacity-100"
              }`}
            >
              <LazyThumb>
                <SlideRenderer code={code} item={s.item} page={s.page} role="viewer" thumb />
              </LazyThumb>
              <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[10px] text-slate-200 tabular-nums">
                {i + 1}
              </span>
            </button>
          ))}
        </div>
        <span className="text-sm text-slate-400 tabular-nums lg:hidden">
          {slides.length ? cur + 1 : 0}/{slides.length}
        </span>
        <button
          onClick={() => go(cur + 1)}
          disabled={cur < 0 || cur >= slides.length - 1}
          aria-label="Next slide"
          className={`${iconBtn} size-10 bg-indigo-500 text-white hover:bg-indigo-400 disabled:bg-white/5`}
        >
          <ChevronRight className="size-5" />
        </button>
      </footer>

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
    <kbd className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
      {children}
    </kbd>
  );
}
