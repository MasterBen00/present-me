import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { orientationOf, type Orientation } from "../../shared/protocol";
import { Backdrop, glass, stageShadow } from "../components/Backdrop";
import { Maximize, Minimize } from "../components/icons";
import { InkLayer } from "../components/InkLayer";
import { ThemeToggle } from "../components/ThemeToggle";
import { BrandMark } from "../components/Brand";
import { CopyButton } from "../components/CopyButton";
import { SlideRenderer } from "../components/SlideRenderer";
import {
  HighlightedQuestion,
  NoticeToast,
  QaButton,
  QaSheet,
  ViewerPoll,
} from "../components/ViewerAudience";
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
      <motion.div variants={enter} className="mb-3">
        <BrandMark className="size-14" />
      </motion.div>
      <motion.h1
        variants={enter}
        className="text-3xl font-extrabold tracking-tight text-fg sm:text-4xl"
      >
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
          className="inline-flex h-11 items-center rounded-full bg-gradient-to-r from-brand-500 via-[#5b8cff] to-signal-500 px-6 font-semibold text-white shadow-[0_12px_28px_-12px_rgb(124_108_255/0.9)] hover:brightness-110"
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
  const [nativeFs, setNativeFs] = useState(false);
  // Where the browser has no full-screen API (iPhone Safari), the page itself goes slide-only.
  const [pageFs, setPageFs] = useState(false);
  const fs = nativeFs || pageFs;
  // This viewer's own layout choice; null follows the presenter's setting.
  const [layout, setLayout] = useState<Orientation | null>(null);
  const [awake, setAwake] = useState(true);
  const [qaOpen, setQaOpen] = useState(false);
  const closeQa = useCallback(() => setQaOpen(false), []);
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
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (pageFs) return setPageFs(false);
    wake();
    const el = rootRef.current;
    if (el?.requestFullscreen && document.fullscreenEnabled)
      el.requestFullscreen().catch(() => setPageFs(true));
    else setPageFs(true);
  }, [pageFs, wake]);

  useEffect(() => {
    const on = () => setNativeFs(!!document.fullscreenElement);
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      if ((e.key === "f" || e.key === "F") && !e.metaKey && !e.ctrlKey) toggleFs();
      // The browser handles Escape itself in real full screen.
      if (e.key === "Escape") setPageFs(false);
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

  const cur = slides.length ? slideIndex(slides, s.state.itemIndex, s.state.page) : -1;
  const slide = slides[cur];
  const item = slide?.item ?? s.meta.items[s.state.itemIndex];
  const page = slide?.page ?? s.state.page;
  const isActiveSlide = !slide || (slide.itemIndex === s.state.itemIndex && page === s.state.page);
  const ptr = isActiveSlide ? s.state.pointer : null;
  const progress = slides.length ? (cur + 1) / slides.length : 0;
  const hideChrome = fs && !awake;
  // Ink and the laser are placed on the presenter's stage shape. When this viewer picks the other
  // shape, they're drawn in a centered box of the presenter's shape so they stay on the slide.
  const sourcePortrait = orientationOf(s.meta) === "portrait";
  const portrait = (layout ?? orientationOf(s.meta)) === "portrait";
  const switchLayout = () => setLayout(portrait ? "landscape" : "portrait");
  const switchLabel = portrait ? "Switch to landscape" : "Switch to portrait";
  const shapeIcon = (
    <span
      aria-hidden
      className={`rounded-[3px] border-2 border-current ${portrait ? "h-3 w-5" : "h-5 w-3"}`}
    />
  );

  const live = (
    <span className="inline-flex h-10 items-center gap-1.5 rounded-full bg-rose-500/12 px-3 font-mono text-[11px] font-semibold tracking-wider text-rose-600 uppercase dark:text-rose-300">
      <span
        className={`size-1.5 rounded-full ${s.connected ? "animate-pulse bg-rose-500" : "bg-amber-400"}`}
      />
      {s.connected ? "LIVE" : "Reconnecting"}
    </span>
  );

  const stage = (
    <div
      data-theme="dark"
      className={`relative overflow-hidden bg-black ${
        portrait
          ? "aspect-[9/16] w-[min(100cqw,calc(100cqh*9/16))]"
          : `aspect-video ${
              fs
                ? "w-[min(100cqw,calc(100cqh*16/9))]"
                : "w-full sm:w-[min(100cqw,calc(100cqh*16/9))] phone-landscape:w-[min(100cqw,calc(100cqh*16/9))]"
            }`
      } ${fs ? "" : `rounded-2xl phone-landscape:rounded-none ${stageShadow}`}`}
    >
      {item ? (
        <SlideRenderer
          key={item.id}
          code={code}
          item={item}
          page={page}
          media={isActiveSlide ? s.state.media : undefined}
          offset={s.offset}
          role="viewer"
        />
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
          <p className="font-medium text-fg">Waiting for the presenter…</p>
          <p className="text-sm text-muted">Slides will appear here as soon as they start.</p>
        </div>
      )}
      <div
        className={`pointer-events-none absolute ${
          sourcePortrait === portrait
            ? "inset-0"
            : sourcePortrait
              ? "inset-y-0 left-1/2 aspect-[9/16] -translate-x-1/2"
              : "inset-x-0 top-1/2 aspect-video -translate-y-1/2"
        }`}
      >
        <InkLayer strokes={isActiveSlide ? s.ink : []} portrait={sourcePortrait} />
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
        // Phones in portrait scroll when the cards under the slide don't fit (short screens).
        fs ? "bg-black" : "bg-page max-sm:overflow-y-auto phone-landscape:bg-black"
      } ${hideChrome ? "cursor-none" : ""}`}
    >
      {!fs && (
        <div className="phone-landscape:hidden">
          <Backdrop />
        </div>
      )}

      {/* Full screen shows only the slide. The one control left is the way out, and it appears
          only while the pointer moves or the screen is tapped. */}
      {fs && (
        <button
          onClick={toggleFs}
          title="Exit full screen (F)"
          aria-label="Exit full screen"
          className={`absolute top-3 right-3 z-10 inline-flex size-10 items-center justify-center rounded-xl bg-black/60 text-white backdrop-blur transition-opacity duration-200 hover:bg-black/80 ${
            hideChrome ? "pointer-events-none opacity-0" : "opacity-100"
          }`}
        >
          <Minimize />
        </button>
      )}

      {!fs && (
        <header
          className={`relative z-10 mx-3 mt-3 flex items-center gap-2 rounded-full p-1.5 pr-2 sm:mx-6 sm:mt-4 phone-landscape:hidden ${glass}`}
        >
          <BrandMark className="size-9" />
          <div className="min-w-0 flex-1 pl-1">
            <p className="truncate font-display font-bold leading-tight text-fg">{s.meta.title}</p>
            <p className="font-mono text-[10px] tracking-widest text-muted uppercase">
              Code <span className="text-fg-2">{code}</span>
            </p>
          </div>
          <QaButton
            qa={s.qa}
            onClick={() => setQaOpen(true)}
            className="hidden h-10 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-sm font-medium text-fg hover:bg-surface-4 sm:inline-flex"
          />
          <CopyButton
            text={window.location.origin + window.location.pathname}
            label="Copy viewer link"
            className="hidden min-h-10 shrink-0 !rounded-full sm:inline-flex"
          />
          <ThemeToggle className="!rounded-full" />
          <button
            onClick={switchLayout}
            title={switchLabel}
            aria-label={switchLabel}
            className="hidden size-10 items-center justify-center rounded-full bg-surface-2 text-fg hover:bg-surface-4 sm:inline-flex"
          >
            {shapeIcon}
          </button>
          {live}
          <button
            onClick={toggleFs}
            title="Full screen (F)"
            aria-label="Full screen"
            className="hidden size-10 items-center justify-center rounded-full bg-surface-2 text-fg hover:bg-surface-4 sm:inline-flex"
          >
            <Maximize />
          </button>
        </header>
      )}

      {/* Stage area. */}
      <main
        className={`relative flex items-center justify-center ${
          fs
            ? "min-h-0 flex-1 [container-type:size]"
            : portrait
              ? // A portrait stage is height-bound, so it's fitted to the free space on every screen.
                "min-h-0 flex-1 px-4 [container-type:size] sm:px-6 sm:pb-2 phone-landscape:p-0"
              : "px-4 sm:min-h-0 sm:flex-1 sm:px-6 sm:pb-2 sm:[container-type:size] phone-landscape:min-h-0 phone-landscape:flex-1 phone-landscape:p-0 phone-landscape:[container-type:size]"
        }`}
      >
        {stage}
      </main>

      {/* Footer progress (desktop/tablet). */}
      {!fs && slides.length > 0 && (
        <footer
          className={`relative z-10 mx-auto mb-4 hidden w-full max-w-xl items-center gap-4 rounded-full px-5 py-2.5 sm:flex phone-landscape:!hidden ${glass}`}
        >
          <span className="font-mono text-xs text-fg-2 tabular-nums">
            <span className="font-semibold text-fg">{String(cur + 1).padStart(2, "0")}</span> /{" "}
            {String(slides.length).padStart(2, "0")}
          </span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
            {/* Instant, like the slide change it reflects. */}
            <div
              className="h-full origin-left rounded-full bg-gradient-to-r from-brand-400 to-signal-400"
              style={{ transform: `scaleX(${progress})` }}
            />
          </div>
        </footer>
      )}

      {/* Highlighted question: over the screen on larger screens and in full screen. */}
      <div
        className={`pointer-events-none absolute inset-x-0 z-20 justify-center px-4 sm:px-6 ${
          fs ? "top-4 flex" : "top-20 hidden sm:flex phone-landscape:top-3"
        }`}
      >
        <HighlightedQuestion qa={s.qa} className="pointer-events-auto w-full max-w-xl" />
      </div>

      {/* Phone portrait: info card under the slide. */}
      {!fs && (
        <section className="relative mt-4 space-y-4 px-4 pb-6 sm:hidden phone-landscape:hidden">
          <HighlightedQuestion qa={s.qa} />
          <QaButton
            qa={s.qa}
            onClick={() => setQaOpen(true)}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-surface-2 font-semibold text-fg shadow-[0_0_0_1px_var(--line-2)] hover:bg-surface-4"
          />
          <div className={`space-y-3 rounded-3xl p-4 ${glass}`}>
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
                className="h-full origin-left rounded-full bg-gradient-to-r from-brand-400 to-signal-400"
                style={{ transform: `scaleX(${progress})` }}
              />
            </div>
          </div>
          <button
            onClick={toggleFs}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-brand-500 via-[#5b8cff] to-signal-500 font-semibold text-white shadow-[0_12px_32px_-12px_rgb(124_108_255/0.9)]"
          >
            <Maximize /> Watch full screen
          </button>
          <button
            onClick={switchLayout}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-surface-2 font-medium text-fg hover:bg-surface-4"
          >
            {shapeIcon} {switchLabel}
          </button>
          <CopyButton
            text={window.location.origin + window.location.pathname}
            label="Copy viewer link"
            className="h-12 w-full justify-center !rounded-full"
          />
          {!portrait && (
            <p className="text-center text-xs text-subtle">
              Tip: turn your phone sideways for a bigger slide.
            </p>
          )}
        </section>
      )}

      <ViewerPoll poll={s.poll} mine={s.mine} setMine={s.setMine} send={s.send} />
      <QaSheet
        open={qaOpen}
        onClose={closeQa}
        qa={s.qa}
        mine={s.mine}
        setMine={s.setMine}
        send={s.send}
        notice={s.notice}
      />
      <NoticeToast notice={s.notice} />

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
