import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize, Minimize } from "../components/icons";
import { SlideRenderer } from "../components/SlideRenderer";
import { api, ApiError } from "../lib/api";
import { EASE_OUT, enter, spring, stagger } from "../lib/motion";
import { navigate } from "../lib/nav";
import { flatten, slideIndex } from "../lib/slides";
import { useSession } from "../lib/useSession";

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
      <motion.h1 variants={enter} className="text-2xl font-semibold text-white">
        {title}
      </motion.h1>
      {text && (
        <motion.p variants={enter} className="max-w-md text-slate-400">
          {text}
        </motion.p>
      )}
      {/* Animate a wrapper: buttons carry a CSS transform transition that would fight Motion. */}
      <motion.div variants={enter} className="mt-2">
        <button
          onClick={() => navigate("/")}
          className="rounded-xl bg-slate-800 px-4 py-2 hover:bg-slate-700"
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
      () => !dead && setProbe("ok"),
      (e) => !dead && setProbe(e instanceof ApiError && e.status === 410 ? "expired" : "missing"),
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
  const stageRef = useRef<HTMLDivElement>(null);
  const [fs, setFs] = useState(false);
  const [awake, setAwake] = useState(true);
  const idle = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Controls fade out after a few idle seconds so the slide gets the whole screen.
  const wake = useCallback(() => {
    setAwake(true);
    clearTimeout(idle.current);
    idle.current = setTimeout(() => setAwake(false), IDLE_MS);
  }, []);
  useEffect(() => {
    // Starts visible; just arm the first idle timer.
    idle.current = setTimeout(() => setAwake(false), IDLE_MS);
    return () => clearTimeout(idle.current);
  }, []);

  const toggleFs = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stageRef.current?.requestFullscreen();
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
  // Keep controls pinned while there's something the viewer should see.
  const showChrome = awake || !s.connected || !item;

  return (
    <div
      ref={stageRef}
      onPointerMove={wake}
      onPointerDown={wake}
      className={`relative h-full overflow-hidden bg-black text-slate-200 ${showChrome ? "" : "cursor-none"}`}
    >
      {/* Slide */}
      <div className="absolute inset-0">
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
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <p className="text-lg font-medium text-white">{s.meta.title}</p>
            <p className="text-slate-400">Waiting for the presenter to add slides…</p>
            <p className="mt-2 font-mono text-sm tracking-[0.3em] text-slate-500">{code}</p>
          </div>
        )}

        {/* Laser pointer: transform-positioned, short linear glide smooths ~30 updates/s. */}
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

      {/* Top controls: fade + tiny lift, CSS transitions so rapid mouse moves retarget smoothly. */}
      <header
        className={`absolute inset-x-0 top-0 z-10 flex items-center gap-3 bg-gradient-to-b from-black/80 via-black/40 to-transparent px-4 pt-3 pb-10 transition-[opacity,translate] duration-200 ease-[var(--ease-out-strong)] ${
          showChrome ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-1 opacity-0"
        }`}
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white">{s.meta.title}</p>
          <p className="flex items-center gap-1.5 text-xs text-slate-400">
            <span
              className={`size-1.5 rounded-full ${s.connected ? "bg-red-500" : "bg-amber-400"}`}
            />
            {s.connected ? "Live" : "Reconnecting"}
            {slides.length > 0 && (
              <span className="tabular-nums">
                {" · "}
                {cur + 1} / {slides.length}
              </span>
            )}
          </p>
        </div>
        <button
          onClick={toggleFs}
          title="Full screen (F)"
          aria-label={fs ? "Exit full screen" : "Full screen"}
          className="inline-flex size-9 items-center justify-center rounded-lg bg-white/10 text-white backdrop-blur hover:bg-white/20"
        >
          {fs ? <Minimize /> : <Maximize />}
        </button>
      </header>

      {/* Deck progress along the bottom edge; shown with the controls. Instant, like the slide. */}
      {slides.length > 1 && (
        <div
          className={`absolute inset-x-0 bottom-0 z-10 h-0.5 bg-white/10 transition-opacity duration-200 ${showChrome ? "opacity-100" : "opacity-0"}`}
        >
          <div
            className="h-full origin-left bg-white/70"
            style={{ transform: `scaleX(${(cur + 1) / slides.length})` }}
          />
        </div>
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
            className="absolute bottom-6 left-1/2 z-20 -ml-[5.5rem] w-44 rounded-full bg-amber-500/15 px-4 py-2 text-center text-sm text-amber-200 shadow-[0_0_0_1px_rgba(251,191,36,0.3)] backdrop-blur"
          >
            Reconnecting…
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
