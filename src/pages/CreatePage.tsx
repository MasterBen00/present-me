import { AnimatePresence, motion } from "motion/react";
import { useCallback, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../lib/api";
import { EASE_OUT, enter, springFast, stagger, swap } from "../lib/motion";
import { navigate } from "../lib/nav";
import { setToken } from "../lib/storage";
import { SiteFooter } from "../components/SiteFooter";
import { Switch } from "../components/Switch";
import { useDocumentTitle } from "../lib/title";
import { useRecent } from "../lib/recent";
import {
  Camera,
  ChevronRight,
  CodeIcon,
  Eye,
  Globe,
  History,
  Lock,
  Pen,
  Play,
  Upload,
  Users,
  YouTube,
} from "../components/icons";
import { Backdrop } from "../components/Backdrop";
import { BrandLink } from "../components/Brand";
import { Link } from "../components/Link";
import { ThemeToggle } from "../components/ThemeToggle";
import { QrScanDialog } from "../components/QrScanDialog";
import { RecentDialog } from "../components/RecentDialog";

const CODE_LENGTH = 6;

/** Accepts a code or a pasted viewer link; maps look-alikes (O→0, I/L→1) like the server does. */
function normalizeCode(raw: string): string {
  const fromLink = /\/v\/([^/?#\s]+)/i.exec(raw)?.[1] ?? raw;
  return fromLink
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
    .replace(/[^0-9A-HJKMNP-TV-Z]/g, "")
    .slice(0, CODE_LENGTH);
}

/**
 * Reads a scanned QR: only a viewer link (…/v/CODE) or a bare code counts, so a QR pointing
 * anywhere else is ignored instead of being squeezed into a code.
 */
function codeFromQr(text: string): string | null {
  const t = text.trim();
  const raw = /\/v\/([^/?#\s]+)/i.exec(t)?.[1] ?? t;
  if (raw.length !== CODE_LENGTH) return null;
  const code = normalizeCode(raw);
  return code.length === CODE_LENGTH ? code : null;
}

export function CreatePage() {
  useDocumentTitle(null);
  const [title, setTitle] = useState("");
  const [recentOpen, setRecentOpen] = useState(false);
  const recent = useRecent();
  const closeRecent = useCallback(() => setRecentOpen(false), []);
  const [deleteOnEnd, setDeleteOnEnd] = useState(false);
  const [busy, setBusy] = useState<"presentation" | "sample" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [join, setJoin] = useState("");
  const [tab, setTab] = useState<"present" | "join">("present");
  const [scanOpen, setScanOpen] = useState(false);
  const closeScan = useCallback(() => setScanOpen(false), []);
  const onScanned = useCallback((code: string) => {
    setScanOpen(false);
    navigate(`/v/${code}`);
  }, []);

  const create = async (sampleDeck: boolean) => {
    if (busy) return;
    setBusy(sampleDeck ? "sample" : "presentation");
    setErr(null);
    try {
      const r = await api.create(
        sampleDeck
          ? { sampleDeck: true }
          : { title: title.trim() || "Untitled presentation", deleteOnEnd },
      );
      setToken(r.code, r.token);
      navigate(r.presenterPath);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to create");
      setBusy(null);
    }
  };

  const doJoin = (e: FormEvent) => {
    e.preventDefault();
    if (join.length === CODE_LENGTH) navigate(`/v/${join}`);
  };

  return (
    <div className="relative flex min-h-full flex-col overflow-x-hidden">
      <Backdrop />

      {/* ── Top nav ─────────────────────────────────────────── */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center gap-2 px-4 py-4 sm:px-6">
        <BrandLink />
        <span className="flex-1" />
        <Link
          href="/about"
          className="hidden rounded-full px-3 py-2 text-sm text-muted transition-colors hover:text-fg sm:inline-flex"
        >
          How it works
        </Link>
        <button
          type="button"
          onClick={() => setRecentOpen(true)}
          aria-haspopup="dialog"
          title="Recent presentations"
          className="relative inline-flex h-10 items-center gap-2 rounded-full bg-surface-2 px-3.5 text-sm font-medium text-fg-2 shadow-[0_0_0_1px_var(--line)] hover:bg-surface-3 hover:text-fg"
        >
          <History />
          <span className="hidden sm:inline">Recent</span>
          {recent.length > 0 && (
            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-gradient-to-r from-brand-500 to-signal-500 px-1.5 text-[11px] leading-5 font-semibold text-white tabular-nums">
              {recent.length}
            </span>
          )}
        </button>
        <ThemeToggle className="!rounded-full" />
      </header>

      <motion.main
        variants={stagger(0.07)}
        initial="hidden"
        animate="show"
        className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-4 pt-6 pb-16 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:pt-12"
      >
        {/* ── Hero copy ─────────────────────────────────────── */}
        <div className="max-lg:text-center">
          <motion.p
            variants={enter}
            className="inline-flex items-center gap-2 rounded-full bg-surface-2 py-1 pr-3 pl-1.5 font-mono text-[11px] tracking-wider text-muted uppercase shadow-[0_0_0_1px_var(--line)]"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2 py-0.5 text-rose-500 dark:text-rose-300">
              <span className="relative flex size-1.5">
                <span className="absolute inset-0 animate-ping rounded-full bg-rose-500 opacity-60" />
                <span className="relative size-1.5 rounded-full bg-rose-500" />
              </span>
              Live
            </span>
            No accounts · No installs
          </motion.p>
          <motion.h1
            variants={enter}
            className="mt-6 text-5xl leading-[0.95] font-extrabold tracking-[-0.04em] text-fg sm:text-6xl lg:text-7xl"
          >
            Present live.
            <br />
            <span className="bg-gradient-to-r from-brand-400 via-[#5b8cff] to-signal-400 bg-clip-text text-transparent">
              Everyone follows.
            </span>
          </motion.h1>
          <motion.p
            variants={enter}
            className="mt-6 max-w-xl text-lg leading-relaxed text-muted max-lg:mx-auto"
          >
            Upload a deck, share a 6-character code, and your audience sees every slide, laser
            pointer and pen stroke on their own screen, the moment it happens.
          </motion.p>
          <motion.ul
            variants={enter}
            className="mt-8 flex flex-wrap gap-2 max-lg:justify-center"
            aria-label="Supported content"
          >
            {FORMATS.map(({ label, Icon }) => (
              <li
                key={label}
                className="inline-flex items-center gap-1.5 rounded-full bg-surface-1 px-3 py-1.5 text-xs font-medium text-fg-2 shadow-[0_0_0_1px_var(--line)]"
              >
                <Icon className="size-3.5 text-accent" />
                {label}
              </li>
            ))}
          </motion.ul>
        </div>

        {/* ── Action card ───────────────────────────────────── */}
        <motion.section
          variants={enter}
          className="relative mx-auto w-full max-w-md lg:max-w-none"
          aria-label="Start or join"
        >
          <div className="relative rounded-[2rem] bg-gradient-to-br from-brand-500/50 via-line-2 to-signal-400/40 p-px">
            <div className="relative rounded-[calc(2rem-1px)] bg-elevated p-2 shadow-[0_40px_80px_-40px_var(--shadow)]">
              <div
                role="tablist"
                aria-label="Choose"
                className="relative grid grid-cols-2 rounded-[1.6rem] bg-surface-2 p-1"
              >
                {(["present", "join"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={tab === t}
                    onClick={() => setTab(t)}
                    className={`relative z-10 flex h-11 items-center justify-center gap-2 rounded-[1.3rem] text-sm font-semibold transition-colors ${
                      tab === t ? "text-fg" : "text-muted hover:text-fg-2"
                    }`}
                  >
                    {tab === t && (
                      <motion.span
                        layoutId="tab-pill"
                        transition={springFast}
                        className="absolute inset-0 -z-10 rounded-[1.3rem] bg-elevated shadow-[0_0_0_1px_var(--line-2),0_6px_16px_-8px_var(--shadow)]"
                      />
                    )}
                    {t === "present" ? <Play className="size-3.5" /> : <Users className="size-4" />}
                    {t === "present" ? "Present" : "Join"}
                  </button>
                ))}
              </div>

              <div className="p-4 sm:p-6">
                <AnimatePresence mode="wait" initial={false}>
                  {tab === "present" ? (
                    <motion.form
                      key="present"
                      {...swapPanel}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void create(false);
                      }}
                      className="space-y-5"
                    >
                      <div>
                        <p className="font-display text-xl font-bold text-fg">
                          Start a presentation
                        </p>
                        <p className="mt-1 text-sm text-muted">
                          You'll add slides next. It takes about ten seconds.
                        </p>
                      </div>
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-medium tracking-wide text-muted uppercase">
                          Title
                        </span>
                        <input
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="e.g. Q4 roadmap"
                          maxLength={120}
                          className={field}
                        />
                      </label>
                      <div className="rounded-2xl bg-surface-1 p-3 shadow-[0_0_0_1px_var(--line)]">
                        <Switch
                          checked={deleteOnEnd}
                          onChange={setDeleteOnEnd}
                          label="Delete everything when it ends"
                          hint="Off: slides stay available for 30 days."
                        />
                      </div>
                      <AnimatePresence initial={false}>
                        {err && (
                          <motion.p
                            initial={{ opacity: 0, y: -4, filter: "blur(4px)" }}
                            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                            exit={{ opacity: 0, filter: "blur(2px)" }}
                            transition={{ duration: 0.2, ease: EASE_OUT }}
                            role="alert"
                            className="text-sm text-danger"
                          >
                            {err}
                          </motion.p>
                        )}
                      </AnimatePresence>
                      <button disabled={busy !== null} className={primaryBtn}>
                        <AnimatePresence mode="wait" initial={false}>
                          <motion.span
                            key={busy === "presentation" ? "busy" : "idle"}
                            {...swap}
                            className="inline-flex items-center gap-2"
                          >
                            {busy === "presentation" ? "Creating…" : "Create presentation"}
                            {busy !== "presentation" && <ChevronRight className="size-4" />}
                          </motion.span>
                        </AnimatePresence>
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void create(true)}
                        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-line-2 bg-surface-2 px-4 py-2 font-semibold text-fg transition-colors hover:bg-surface-3 disabled:opacity-50"
                      >
                        <Play className="size-4" />
                        {busy === "sample" ? "Opening sample deck…" : "Try a sample deck"}
                      </button>
                    </motion.form>
                  ) : (
                    <motion.form key="join" {...swapPanel} onSubmit={doJoin} className="space-y-5">
                      <div className="flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-display text-xl font-bold text-fg">Join as a viewer</p>
                          <p className="mt-1 text-sm text-muted">
                            Type the code on the presenter's screen.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setScanOpen(true)}
                          aria-haspopup="dialog"
                          title="Scan the presenter's QR code"
                          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-sm font-medium text-fg-2 shadow-[0_0_0_1px_var(--line)] hover:bg-surface-3 hover:text-fg"
                        >
                          <Camera />
                          Scan
                        </button>
                      </div>
                      <CodeInput value={join} onChange={setJoin} />
                      <button disabled={join.length !== CODE_LENGTH} className={primaryBtn}>
                        <span className="inline-flex items-center gap-2">
                          Join presentation <ChevronRight className="size-4" />
                        </span>
                      </button>
                    </motion.form>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
          <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-subtle">
            <Lock className="size-3.5" /> Your presenter link is your key. Keep it private.
          </p>
        </motion.section>
      </motion.main>

      {/* ── How it works ────────────────────────────────────── */}
      <section className="relative z-10 mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
        <div className="grid gap-3 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <div
              key={s.title}
              className="group rounded-3xl bg-surface-1 p-6 shadow-[0_0_0_1px_var(--line)] transition-colors hover:bg-surface-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-subtle">0{i + 1}</span>
                <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500/20 to-signal-400/20 text-accent">
                  <s.Icon className="size-5" />
                </span>
              </div>
              <p className="mt-6 font-display text-lg font-bold text-fg">{s.title}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      <SiteFooter className="relative z-10 border-t border-line" />
      <RecentDialog open={recentOpen} onClose={closeRecent} />
      <QrScanDialog open={scanOpen} onClose={closeScan} onCode={onScanned} parse={codeFromQr} />
    </div>
  );
}

const FORMATS = [
  { label: "PDF", Icon: Upload },
  { label: "PowerPoint", Icon: Upload },
  { label: "Images & video", Icon: Eye },
  { label: "YouTube", Icon: YouTube },
  { label: "Live HTML", Icon: CodeIcon },
  { label: "Websites", Icon: Globe },
];

const STEPS = [
  {
    Icon: Upload,
    title: "Build your deck",
    text: "Drop in PDFs, PowerPoint, images, videos, YouTube links or interactive HTML. Mix them freely.",
  },
  {
    Icon: Users,
    title: "Share the code",
    text: "Your audience types a 6-character code or scans the QR. Phones, laptops and TVs all work.",
  },
  {
    Icon: Pen,
    title: "Present together",
    text: "Slide changes, video playback, the laser pointer and your drawings sync to every screen instantly.",
  },
];

const swapPanel = {
  initial: { opacity: 0, y: 6, filter: "blur(4px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  exit: { opacity: 0, y: -4, filter: "blur(2px)" },
  transition: { duration: 0.18, ease: EASE_OUT },
} as const;

const field =
  "w-full rounded-2xl border border-line-2 bg-field px-4 py-3 text-fg placeholder:text-subtle outline-none transition-[border-color,box-shadow] duration-150 focus:border-brand-400 focus:shadow-[0_0_0_4px_rgb(124_108_255/0.18)]";
const primaryBtn =
  "relative inline-flex h-12 w-full items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-r from-brand-500 via-[#5b8cff] to-signal-500 font-semibold text-white shadow-[0_1px_0_0_rgba(255,255,255,0.2)_inset,0_14px_32px_-14px_rgb(124_108_255/0.9)] hover:brightness-110 disabled:bg-none disabled:bg-surface-3 disabled:text-subtle disabled:shadow-none";

/** Six slots over one real input. Characters settle in quickly as they're typed. */
function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <label className="relative block">
      <input
        value={value}
        onChange={(e) => onChange(normalizeCode(e.target.value))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        aria-label="Presentation code"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        className="absolute inset-0 z-10 w-full cursor-text opacity-0"
      />
      <div aria-hidden className="grid grid-cols-6 gap-1.5 sm:gap-2">
        {Array.from({ length: CODE_LENGTH }, (_, i) => {
          const ch = value[i];
          const active =
            focused &&
            (i === value.length || (value.length === CODE_LENGTH && i === CODE_LENGTH - 1));
          return (
            <div
              key={i}
              className={`flex h-16 items-center justify-center rounded-2xl border bg-field font-mono text-2xl font-bold text-fg transition-[border-color,box-shadow] duration-150 ${
                active
                  ? "border-brand-400 shadow-[0_0_0_4px_rgb(124_108_255/0.2)]"
                  : "border-line-2"
              }`}
            >
              {ch && (
                // Keyed by char so a replaced character re-enters. Short and small: it's typed input.
                <motion.span
                  key={ch}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.14, ease: EASE_OUT }}
                >
                  {ch}
                </motion.span>
              )}
            </div>
          );
        })}
      </div>
    </label>
  );
}
