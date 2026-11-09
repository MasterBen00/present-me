import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Backdrop, glass, stageShadow } from "../components/Backdrop";
import { Maximize, Minimize } from "../components/icons";
import { InkLayer } from "../components/InkLayer";
import { ThemeToggle } from "../components/ThemeToggle";
import { SlideRenderer } from "../components/SlideRenderer";
import { api, ApiError } from "../lib/api";
import { EASE_OUT, enter, spring, stagger } from "../lib/motion";
import { navigate } from "../lib/nav";
import { flatten, slideIndex } from "../lib/slides";
import { useSession } from "../lib/useSession";
import { useDocumentTitle } from "../lib/title";
import { forgetRecent, recordRecent, refreshRecent } from "../lib/recent";

function Screen({ title, text }: { title: string; text?: string }) {
  return (
    // Rare, full-screen states (loading, ended, expired): a calm staged entrance.
    <motion.main
      key={title}
      variants={stagger(0.05, 0)}
      initial="hidden"
      animate="show"
      className="flex min-h-full flex-col items-center justify-center gap-3 px-6 text-center"
    >
      <motion.h1 variants={enter} className="text-2xl font-semibold text-fg">
        {title}
      </motion.h1>
      {text && (
        <motion.p variants={enter} className="max-w-md text-muted">
          {text}
        </motion.p>
      )}
      {/* Animate a wrapper: buttons carry a CSS transform transition that would fight Motion. */}
      <motion.div variants={enter} className="mt-2">
        <button
          onClick={() => navigate("/")}
          className="rounded-xl bg-surface-3 px-4 py-2 hover:bg-surface-4"
        >
          Home
        </button>
      </motion.div>
    </motion.main>
  );
}

export function ViewerPage({ code }: { code: string }) {
  const [probe, setProbe] = useState<"loading" | "ok" | "missing" | "expired">("loading");
  useEffect(() => {
    let dead = false;
    api.get(code).then(
      (meta) => {
        if (dead) return;
        recordRecent(meta, "viewer");
        setProbe("ok");
      },
      (e) => {
        if (dead) return;
        forgetRecent(code);
        setProbe(e instanceof ApiError && e.status === 410 ? "expired" : "missing");
      },
    );
    return () => {
      dead = true;
    };
  }, [code]);

  if (probe === "loading") return <Screen title="Loading…" />;
  if (probe === "missing")
    return <Screen title="Presentation not found" text={`No presentation with code ${code}.`} />;
  if (probe === "expired")
    return (
      <Screen
        title="Presentation expired"
        text="This presentation has expired and its content was removed."
      />
    );
  return <Viewer code={code} />;
}

const IDLE_MS = 2500;

function Viewer({ code }: { code: string }) {
  const s = useSession(code, null);
  useDocumentTitle(s.meta ? `${s.meta.title} · Live` : "Live presentation");
  useEffect(() => {
    if (s.meta) refreshRecent(s.meta);
  }, [s.meta]);
  useEffect(() => {
    if (s.ended?.deleted) forgetRecent(code);
  }, [s.ended, code]);
  const rootRef = useRef<HTMLDivElement>(null);
  const [fs, setFs] = useState(false);
  const [awake, setAwake] = useState(true);
  const idle = useRef<ReturnType<typeof setTimeout>>(undefined);

  // In full screen the controls fade out after a few idle seconds.
  const wake = useCallback(() => {
    setAwake(true);
    clearTimeout(idle.current);
    idle.current = setTimeout(() => setAwake(false), IDLE_MS);
  }, []);
  useEffect(() => {
    idle.current = setTimeout(() => setAwake(false), IDLE_MS);
    return () => clearTimeout(idle.current);
  }, []);

  const toggleFs = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen();
  }, []);

  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "f" || e.key === "F") && !e.metaKey && !e.ctrlKey) toggleFs();
    };
    document.addEventListener("fullscreenchange", on);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", on);
      window.removeEventListener("keydown", onKey);
    };
  }, [toggleFs]);

  const slides = useMemo(
    () => (s.meta ? flatten(s.meta.items).filter((x) => x.item.status === "ready") : []),
    [s.meta],
  );

  if (s.ended) {
    return s.ended.deleted ? (
      <Screen
        title="Presentation ended"
        text="The presenter ended this presentation and its content was removed."
      />
    ) : (
      <Screen title="Presentation ended" text="Thanks for watching." />
    );
  }
  if (!s.meta || !s.state) return <Screen title={s.connected ? "Loading…" : "Connecting…"} />;

  const item = s.meta.items[s.state.itemIndex];
  const ptr = s.state.pointer;
  const cur = slides.length ? slideIndex(slides, s.state.itemIndex, s.state.page) : -1;
  const progress = slides.length ? (cur + 1) / slides.length : 0;
  const hideChrome = fs && !awake && s.connected && !!item;

  const live = (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium">
      <span className={`size-1.5 rounded-full ${s.connected ? "bg-red-500" : "bg-amber-400"}`} />
      {s.connected ? "LIVE" : "Reconnecting"}
    </span>
  );

  const stage = (
    <div
      data-theme="dark"
      className={`relative aspect-video overflow-hidden bg-black ${
        fs
          ? "w-[min(100cqw,calc(100cqh*16/9))]"
          : `w-full rounded-2xl sm:w-[min(100cqw,calc(100cqh*16/9))] phone-landscape:w-[min(100cqw,calc(100cqh*16/9))] phone-landscape:rounded-none ${stageShadow}`
      }`}
    >
      {item ? (
        <SlideRenderer
          key={item.id}
          code={code}
          item={item}
          page={s.state.page}
          media={s.state.media}
          offset={s.offset}
          role="viewer"
        />
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
          <p className="font-medium text-fg">Waiting for the presenter…</p>
          <p className="text-sm text-muted">Slides will appear here as soon as they start.</p>
        </div>
      )}
      <InkLayer strokes={s.ink} />
      {/* Laser pointer: transform-positioned, a short linear glide smooths ~30 updates/s. */}
      <div className="pointer-events-none absolute inset-0 [container-type:size]">
        <AnimatePresence>
          {ptr && item && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12, ease: EASE_OUT }}
            >
              <div
                className="absolute top-0 left-0 size-4 rounded-full bg-red-500 shadow-[0_0_12px_4px_rgba(239,68,68,.6)] transition-transform duration-[70ms] ease-linear"
                style={{
                  transform: `translate(calc(${ptr.x} * 100cqw - 50%), calc(${ptr.y} * 100cqh - 50%))`,
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );

  return (
    <div
      ref={rootRef}
      // Full screen is always dark: the slide fills a black screen.
      data-theme={fs ? "dark" : undefined}
      onPointerMove={fs ? wake : undefined}
      onPointerDown={fs ? wake : undefined}
      className={`relative flex h-full flex-col overflow-hidden text-fg-2 ${
        fs ? "bg-black" : "bg-page phone-landscape:bg-black"
      } ${hideChrome ? "cursor-none" : ""}`}
    >
      {!fs && (
        <div className="phone-landscape:hidden">
          <Backdrop />
        </div>
      )}

      {/* Header: in the page flow normally; floats and auto-hides in full screen. */}
      <header
        className={`z-10 flex items-center gap-3 px-4 py-3 sm:px-6 ${
          fs
            ? `absolute inset-x-0 top-0 bg-gradient-to-b from-black/80 to-transparent pb-10 transition-[opacity,translate] duration-200 ease-[var(--ease-out-strong)] ${
                hideChrome ? "pointer-events-none -translate-y-1 opacity-0" : "opacity-100"
              }`
            : "relative phone-landscape:hidden"
        }`}
      >
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-fg">{s.meta.title}</p>
          <p className="text-xs text-muted">
            Code <span className="font-mono tracking-wider text-fg-2">{code}</span>
          </p>
        </div>
        {!fs && <ThemeToggle />}
        {live}
        <button
          onClick={toggleFs}
          title="Full screen (F)"
          aria-label={fs ? "Exit full screen" : "Full screen"}
          className="hidden size-10 items-center justify-center rounded-xl bg-surface-2 text-fg hover:bg-surface-4 sm:inline-flex"
        >
          {fs ? <Minimize /> : <Maximize />}
        </button>
      </header>

      {/* Stage area. */}
      <main
        className={`relative flex items-center justify-center ${
          fs
            ? "min-h-0 flex-1 [container-type:size]"
            : "px-4 sm:min-h-0 sm:flex-1 sm:px-6 sm:pb-2 sm:[container-type:size] phone-landscape:min-h-0 phone-landscape:flex-1 phone-landscape:p-0 phone-landscape:[container-type:size]"
        }`}
      >
        {stage}
      </main>

      {/* Footer progress (desktop/tablet), or floating in full screen. */}
      {slides.length > 0 && (
        <footer
          className={`z-10 hidden items-center gap-4 px-6 py-4 sm:flex ${
            fs
              ? `absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent pt-10 transition-opacity duration-200 ${
                  hideChrome ? "pointer-events-none opacity-0" : "opacity-100"
                }`
              : "relative phone-landscape:!hidden"
          }`}
        >
          <span className="text-sm text-fg-2 tabular-nums">
            Slide <span className="font-semibold text-fg">{cur + 1}</span> of {slides.length}
          </span>
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-3">
            {/* Instant, like the slide change it reflects. */}
            <div
              className="h-full origin-left rounded-full bg-gradient-to-r from-indigo-400 to-violet-400"
              style={{ transform: `scaleX(${progress})` }}
            />
          </div>
        </footer>
      )}

      {/* Phone portrait: info card under the slide. */}
      {!fs && (
        <section className="relative mt-4 space-y-4 px-4 pb-6 sm:hidden phone-landscape:hidden">
          <div className={`space-y-3 rounded-2xl p-4 ${glass}`}>
            <div className="flex items-center justify-between text-sm">
              <span className="text-fg-2 tabular-nums">
                {slides.length ? (
                  <>
                    Slide <span className="font-semibold text-fg">{cur + 1}</span> of{" "}
                    {slides.length}
                  </>
                ) : (
                  "No slides yet"
                )}
              </span>
              <span className="text-xs text-muted">Following the presenter</span>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-surface-3">
              <div
                className="h-full origin-left rounded-full bg-gradient-to-r from-indigo-400 to-violet-400"
                style={{ transform: `scaleX(${progress})` }}
              />
            </div>
          </div>
          <button
            onClick={toggleFs}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-indigo-500 font-medium text-white shadow-[0_12px_32px_-12px_oklch(0.55_0.2_275/0.9)]"
          >
            <Maximize /> Watch full screen
          </button>
          <p className="text-center text-xs text-subtle">
            Tip: turn your phone sideways for a bigger slide.
          </p>
        </section>
      )}

      {/* Connection notice. */}
      <AnimatePresence>
        {!s.connected && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: 8, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, filter: "blur(2px)", transition: { duration: 0.15 } }}
            transition={spring}
            className="absolute bottom-6 left-1/2 z-20 -ml-[5.5rem] w-44 rounded-full bg-amber-500/15 px-4 py-2 text-center text-sm text-warn shadow-[0_0_0_1px_rgba(251,191,36,0.3)] backdrop-blur"
          >
            Reconnecting…
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
