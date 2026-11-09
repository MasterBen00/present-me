import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClientMessage, LiveState, SessionMeta } from "../../shared/protocol";
import { SlideRenderer } from "./SlideRenderer";
import { flatten, slideIndex } from "../lib/slides";
import type { Slide } from "../lib/slides";

interface Props {
  code: string;
  meta: SessionMeta;
  state: LiveState;
  viewers: number;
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

export function PresentView({
  code,
  meta,
  state,
  viewers,
  offset,
  send,
  onEdit,
  onEnd,
  onDelete,
  onPdfPages,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const slideBoxRef = useRef<HTMLDivElement>(null);
  const [pointerOn, setPointerOn] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const lastPtr = useRef(0);

  const slides = useMemo<Slide[]>(
    () => flatten(meta.items).filter((s) => s.item.status === "ready"),
    [meta.items],
  );
  const cur = slides.length ? slideIndex(slides, state.itemIndex, state.page) : -1;
  const slide = cur >= 0 ? slides[cur] : undefined;
  const next = cur >= 0 ? slides[cur + 1] : undefined;

  useEffect(() => {
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, []);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      switch (e.key) {
        case "ArrowRight":
        case "PageDown":
        case " ":
          e.preventDefault();
          go(cur + 1);
          break;
        case "ArrowLeft":
        case "PageUp":
          e.preventDefault();
          go(cur - 1);
          break;
        case "f":
        case "F":
          toggleFs();
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, cur, toggleFs]);

  const onMove = (e: React.MouseEvent) => {
    if (!pointerOn) return;
    const now = performance.now();
    if (now - lastPtr.current < 33) return;
    lastPtr.current = now;
    const r = slideBoxRef.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return;
    send({
      t: "pointer",
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    });
  };

  const hidePointer = () => send({ t: "pointer", hide: true });

  const btn = "rounded-lg bg-slate-800 px-3 py-2 text-sm hover:bg-slate-700 disabled:opacity-40";

  return (
    <div ref={rootRef} className="flex h-full flex-col bg-slate-950">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-3 py-2 text-sm">
        <button onClick={onEdit} className={btn}>
          ← Edit
        </button>
        <span className="min-w-0 flex-1 truncate font-medium">{meta.title}</span>
        <span className="font-mono text-slate-400">{fmtTime(elapsed)}</span>
        <span className="text-slate-400">
          {viewers} viewer{viewers === 1 ? "" : "s"}
        </span>
        <button
          onClick={() => {
            if (pointerOn) hidePointer();
            setPointerOn(!pointerOn);
          }}
          className={`${btn} ${pointerOn ? "!bg-red-600 hover:!bg-red-500" : ""}`}
        >
          Pointer {pointerOn ? "on" : "off"}
        </button>
        <button onClick={toggleFs} className={btn}>
          Full screen (f)
        </button>
        <button
          onClick={() => {
            const msg = meta.deleteOnEnd
              ? "End the presentation? All content will be permanently deleted."
              : "End the presentation? Viewers will be disconnected; content is kept until it expires.";
            if (confirm(msg)) onEnd();
          }}
          className={`${btn} !bg-indigo-700 hover:!bg-indigo-600`}
        >
          End
        </button>
        <button
          onClick={() =>
            confirm("Delete this presentation and all its content now? This cannot be undone.") &&
            onDelete()
          }
          className={`${btn} text-red-400`}
        >
          Delete now
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:flex-row">
        <div
          ref={slideBoxRef}
          onMouseMove={onMove}
          onMouseLeave={() => pointerOn && hidePointer()}
          className={`min-h-0 flex-1 overflow-hidden rounded-xl bg-black ${pointerOn ? "cursor-crosshair" : ""}`}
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
            <div className="flex h-full items-center justify-center text-slate-500">
              Nothing to present.
            </div>
          )}
        </div>
        <div className="hidden w-64 shrink-0 flex-col gap-2 lg:flex">
          <p className="text-xs uppercase tracking-wide text-slate-500">Next</p>
          <div className="aspect-video overflow-hidden rounded-lg bg-black">
            {next ? (
              <SlideRenderer code={code} item={next.item} page={next.page} role="viewer" thumb />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-500">
                End of deck
              </div>
            )}
          </div>
          <p className="mt-2 text-sm text-slate-400">
            Slide {cur + 1} / {slides.length}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-slate-800 px-3 py-2">
        <button onClick={() => go(cur - 1)} disabled={cur <= 0} className={btn}>
          ◀ Prev
        </button>
        <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto py-1">
          {slides.map((s, i) => (
            <button
              key={`${s.item.id}:${s.page}`}
              onClick={() => go(i)}
              className={`h-14 w-24 shrink-0 overflow-hidden rounded border-2 bg-black ${
                i === cur ? "border-indigo-500" : "border-transparent hover:border-slate-600"
              }`}
              aria-label={`Slide ${i + 1}`}
            >
              <LazyThumb>
                <SlideRenderer code={code} item={s.item} page={s.page} role="viewer" thumb />
              </LazyThumb>
            </button>
          ))}
        </div>
        <button
          onClick={() => go(cur + 1)}
          disabled={cur < 0 || cur >= slides.length - 1}
          className={btn}
        >
          Next ▶
        </button>
      </div>
    </div>
  );
}
