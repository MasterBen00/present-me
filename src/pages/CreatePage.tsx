import { AnimatePresence, motion } from "motion/react";
import { useCallback, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../lib/api";
import { EASE_OUT, enter, stagger, swap } from "../lib/motion";
import { navigate } from "../lib/nav";
import { setToken } from "../lib/storage";
import { SiteFooter } from "../components/SiteFooter";
import { Switch } from "../components/Switch";
import { useDocumentTitle } from "../lib/title";
import { useRecent } from "../lib/recent";
import { Camera, History } from "../components/icons";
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
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [join, setJoin] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const closeScan = useCallback(() => setScanOpen(false), []);
  const onScanned = useCallback((code: string) => {
    setScanOpen(false);
    navigate(`/v/${code}`);
  }, []);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await api.create({ title: title.trim() || "Untitled presentation", deleteOnEnd });
      setToken(r.code, r.token);
      navigate(`/p/${r.code}/${r.token}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to create");
      setBusy(false);
    }
  };

  const doJoin = (e: FormEvent) => {
    e.preventDefault();
    if (join.length === CODE_LENGTH) navigate(`/v/${join}`);
  };

  return (
    <div className="relative min-h-full overflow-hidden">
      {/* Static decorative glow; no motion. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-40 h-[28rem] bg-[radial-gradient(ellipse_at_center,oklch(0.5_0.2_280/0.32),transparent_65%)]"
      />

      <motion.main
        variants={stagger()}
        initial="hidden"
        animate="show"
        className="relative mx-auto flex min-h-full max-w-md flex-col justify-center gap-5 px-4 py-12"
      >
        <motion.header variants={enter} className="mb-2 flex items-center gap-3">
          <Logo />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold tracking-tight text-fg">Present Me</h1>
            <p className="text-sm text-muted">Present live. Viewers follow every slide.</p>
          </div>
          <button
            type="button"
            onClick={() => setRecentOpen(true)}
            aria-haspopup="dialog"
            title="Recent presentations"
            className="relative inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-surface-2 px-3 text-sm font-medium text-fg-2 shadow-[0_0_0_1px_var(--line)] hover:bg-surface-3 hover:text-fg"
          >
            <History />
            <span className="hidden sm:inline">Recent</span>
            {recent.length > 0 && (
              <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-brand-500 px-1.5 text-[11px] leading-5 font-semibold text-white tabular-nums">
                {recent.length}
              </span>
            )}
          </button>
        </motion.header>

        <motion.form variants={enter} onSubmit={create} className={card}>
          <h2 className="text-sm font-medium text-fg-2">New presentation</h2>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Presentation title"
            aria-label="Presentation title"
            maxLength={120}
            className={field}
          />
          <Switch
            checked={deleteOnEnd}
            onChange={setDeleteOnEnd}
            label="Delete everything when it ends"
            hint="Off: slides stay available for 30 days."
          />
          <AnimatePresence initial={false}>
            {err && (
              <motion.p
                initial={{ opacity: 0, y: -4, filter: "blur(4px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, filter: "blur(2px)" }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                role="alert"
                className="text-sm text-red-400"
              >
                {err}
              </motion.p>
            )}
          </AnimatePresence>
          <button
            disabled={busy}
            className="relative h-11 w-full overflow-hidden rounded-xl bg-gradient-to-r from-brand-500 via-[#5b8cff] to-signal-500 font-semibold text-white shadow-[0_1px_0_0_rgba(255,255,255,0.18)_inset,0_10px_28px_-10px_rgb(124_108_255/0.8)] hover:brightness-110 disabled:opacity-60"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={busy ? "busy" : "idle"} {...swap} className="block">
                {busy ? "Creating…" : "Create presentation"}
              </motion.span>
            </AnimatePresence>
          </button>
        </motion.form>

        <motion.form variants={enter} onSubmit={doJoin} className={card}>
          <div className="flex items-center gap-3">
            <h2 className="flex-1 text-sm font-medium text-fg-2">Join as a viewer</h2>
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              aria-haspopup="dialog"
              title="Scan the presenter's QR code"
              className="-my-1.5 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-surface-2 px-3 text-sm font-medium text-fg-2 shadow-[0_0_0_1px_var(--line)] hover:bg-surface-3 hover:text-fg"
            >
              <Camera />
              Scan QR
            </button>
          </div>
          <CodeInput value={join} onChange={setJoin} />
          <button
            disabled={join.length !== CODE_LENGTH}
            className="h-11 w-full rounded-xl bg-surface-3 font-medium text-fg hover:bg-surface-4 disabled:text-subtle disabled:hover:bg-surface-3"
          >
            Join
          </button>
        </motion.form>

        <motion.p variants={enter} className="text-center text-xs text-subtle">
          No accounts. Your presenter link is your key, so keep it private.
        </motion.p>

        <motion.div variants={enter} className="mt-6">
          <SiteFooter />
        </motion.div>
      </motion.main>
      <RecentDialog open={recentOpen} onClose={closeRecent} />
      <QrScanDialog open={scanOpen} onClose={closeScan} onCode={onScanned} parse={codeFromQr} />
    </div>
  );
}

const card =
  "space-y-4 rounded-3xl bg-surface-card p-6 shadow-[0_1px_0_0_rgba(255,255,255,0.04)_inset,0_0_0_1px_var(--line-2),0_24px_48px_-24px_var(--shadow)] backdrop-blur";
const field =
  "w-full rounded-xl border border-line-2 bg-field px-3.5 py-2.5 text-fg placeholder:text-subtle outline-none transition-colors duration-150 focus:border-brand-400";

function Logo() {
  return (
    <div className="flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 via-[#5b8cff] to-signal-400 text-white shadow-[0_10px_28px_-10px_rgb(124_108_255/0.9)]">
      <svg
        viewBox="0 0 24 24"
        className="size-6"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="2.5" y="6" width="14" height="10" rx="2" />
        <path d="M7 20h5" />
        <path d="M19.2 8.6a3.6 3.6 0 0 1 0 4.8M21.6 6.4a7 7 0 0 1 0 9.2" />
        <circle cx="9.5" cy="11" r="1.6" fill="currentColor" stroke="none" />
      </svg>
    </div>
  );
}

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
      <div aria-hidden className="grid grid-cols-6 gap-2">
        {Array.from({ length: CODE_LENGTH }, (_, i) => {
          const ch = value[i];
          const active =
            focused &&
            (i === value.length || (value.length === CODE_LENGTH && i === CODE_LENGTH - 1));
          return (
            <div
              key={i}
              className={`flex h-14 items-center justify-center rounded-xl border bg-field font-mono text-2xl font-semibold text-fg transition-[border-color,box-shadow] duration-150 ${
                active
                  ? "border-brand-400 shadow-[0_0_0_3px_oklch(0.6_0.2_275/0.25)]"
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
