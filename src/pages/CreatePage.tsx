import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { FormEvent } from "react";
import { api } from "../lib/api";
import { EASE_OUT, enter, stagger, swap } from "../lib/motion";
import { navigate } from "../lib/nav";
import { setToken } from "../lib/storage";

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

export function CreatePage() {
  const [title, setTitle] = useState("");
  const [deleteOnEnd, setDeleteOnEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [join, setJoin] = useState("");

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
        className="pointer-events-none absolute inset-x-0 -top-40 h-[28rem] bg-[radial-gradient(ellipse_at_center,oklch(0.45_0.18_275/0.35),transparent_65%)]"
      />

      <motion.main
        variants={stagger()}
        initial="hidden"
        animate="show"
        className="relative mx-auto flex min-h-full max-w-md flex-col justify-center gap-5 px-4 py-12"
      >
        <motion.header variants={enter} className="mb-2 flex items-center gap-3">
          <Logo />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-white">Present Me</h1>
            <p className="text-sm text-slate-400">Present live. Viewers follow every slide.</p>
          </div>
        </motion.header>

        <motion.form variants={enter} onSubmit={create} className={card}>
          <h2 className="text-sm font-medium text-slate-300">New presentation</h2>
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
            className="relative h-11 w-full overflow-hidden rounded-xl bg-indigo-500 font-medium text-white shadow-[0_1px_0_0_rgba(255,255,255,0.15)_inset,0_8px_24px_-8px_oklch(0.55_0.2_275/0.7)] hover:bg-indigo-400 disabled:opacity-60"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={busy ? "busy" : "idle"} {...swap} className="block">
                {busy ? "Creating…" : "Create presentation"}
              </motion.span>
            </AnimatePresence>
          </button>
        </motion.form>

        <motion.form variants={enter} onSubmit={doJoin} className={card}>
          <h2 className="text-sm font-medium text-slate-300">Join as a viewer</h2>
          <CodeInput value={join} onChange={setJoin} />
          <button
            disabled={join.length !== CODE_LENGTH}
            className="h-11 w-full rounded-xl bg-slate-800 font-medium text-slate-100 hover:bg-slate-700 disabled:text-slate-500 disabled:hover:bg-slate-800"
          >
            Join
          </button>
        </motion.form>

        <motion.p variants={enter} className="text-center text-xs text-slate-500">
          No accounts. Your presenter link is your key, so keep it private.
        </motion.p>
      </motion.main>
    </div>
  );
}

const card =
  "space-y-4 rounded-2xl bg-slate-900/70 p-5 shadow-[0_0_0_1px_rgba(148,163,184,0.12),0_12px_32px_-12px_rgba(0,0,0,0.6)] backdrop-blur";
const field =
  "w-full rounded-xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5 text-slate-100 placeholder:text-slate-500 outline-none transition-colors duration-150 focus:border-indigo-400";

function Logo() {
  return (
    <div className="flex size-11 items-center justify-center rounded-xl bg-indigo-500 text-white shadow-[0_8px_24px_-8px_oklch(0.55_0.2_275/0.8)]">
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2}>
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M12 16v4M8 20h8" strokeLinecap="round" />
        <path d="M10 8.5v3l3-1.5z" fill="currentColor" stroke="none" />
      </svg>
    </div>
  );
}

function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center gap-3 rounded-xl text-left active:!transform-none"
    >
      <span
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors duration-200 ${checked ? "bg-indigo-500" : "bg-slate-700"}`}
      >
        {/* Thumb slides with transform only. */}
        <span
          className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform duration-200 ease-[var(--ease-out-strong)] ${checked ? "translate-x-4" : ""}`}
        />
      </span>
      <span>
        <span className="block text-sm text-slate-200">{label}</span>
        <span className="block text-xs text-slate-400">{hint}</span>
      </span>
    </button>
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
              className={`flex h-14 items-center justify-center rounded-xl border bg-slate-950/60 font-mono text-2xl font-semibold text-white transition-[border-color,box-shadow] duration-150 ${
                active
                  ? "border-indigo-400 shadow-[0_0_0_3px_oklch(0.6_0.2_275/0.25)]"
                  : "border-slate-700/80"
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
