import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { POLL_LIMITS, type PollInput } from "../../shared/protocol";
import { sumVotes } from "../lib/audience";
import { spring } from "../lib/motion";
import { Check, Plus, X } from "./icons";

export const primaryBtn =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-brand-500 via-[#5b8cff] to-signal-500 px-5 text-sm font-semibold text-white shadow-[0_12px_28px_-12px_rgb(124_108_255/0.9)] hover:brightness-110 disabled:opacity-40 disabled:hover:brightness-100";
export const secondaryBtn =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-surface-2 px-4 text-sm font-medium text-fg-2 shadow-[0_0_0_1px_var(--line)] hover:bg-surface-3 hover:text-fg disabled:opacity-40";
export const monoLabel = "font-mono text-[10px] tracking-widest text-muted uppercase";
const field =
  "w-full rounded-2xl bg-field px-4 py-3 text-sm text-fg shadow-[0_0_0_1px_var(--line-2)] outline-none placeholder:text-subtle focus:shadow-[0_0_0_2px_var(--color-brand-400)]";

/**
 * Result bars. Each bar grows with a transform (cheap, smooth when votes stream in).
 * `mine` marks the option this viewer picked.
 */
export function PollBars({
  options,
  votes,
  mine,
  size = "md",
}: {
  options: string[];
  votes: number[];
  mine?: number;
  size?: "md" | "lg";
}) {
  const total = sumVotes(votes);
  const top = Math.max(...votes, 0);
  return (
    <ol className={size === "lg" ? "space-y-2.5" : "space-y-2"}>
      {options.map((o, i) => {
        const n = votes[i] ?? 0;
        const pct = total ? Math.round((n / total) * 100) : 0;
        const leading = n > 0 && n === top;
        return (
          <li
            key={i}
            className="relative overflow-hidden rounded-2xl bg-surface-2 shadow-[0_0_0_1px_var(--line)]"
          >
            <motion.span
              aria-hidden
              className={`absolute inset-0 origin-left ${
                leading
                  ? "bg-gradient-to-r from-brand-500/55 to-signal-500/45"
                  : "bg-gradient-to-r from-brand-500/25 to-signal-500/15"
              }`}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: total ? n / total : 0 }}
              transition={spring}
            />
            <span
              className={`relative flex items-center gap-3 px-4 ${size === "lg" ? "py-3.5" : "py-2.5"}`}
            >
              <span
                className={`min-w-0 flex-1 break-words font-medium text-fg ${size === "lg" ? "text-base" : "text-sm"}`}
              >
                {o}
                {mine === i && (
                  <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-signal-500/20 px-2 py-0.5 align-middle font-mono text-[10px] font-semibold tracking-wider text-signal-700 uppercase dark:text-signal-300">
                    <Check className="size-3" /> You
                  </span>
                )}
              </span>
              <span className="font-mono text-xs text-muted tabular-nums">{n}</span>
              <span
                className={`w-11 text-right font-mono font-semibold text-fg tabular-nums ${size === "lg" ? "text-base" : "text-sm"}`}
              >
                {pct}%
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export interface ComposerAction {
  label: string;
  launch: boolean;
  primary?: boolean;
}

/** Question + 2–6 options. Used in the editor (prepare ahead) and on the presenter screen. */
export function PollComposer({
  initial,
  actions,
  onSubmit,
  onCancel,
}: {
  initial?: PollInput;
  actions: ComposerAction[];
  onSubmit: (input: PollInput, launch: boolean) => void;
  onCancel?: () => void;
}) {
  const [question, setQuestion] = useState(initial?.question ?? "");
  const [options, setOptions] = useState<string[]>(initial?.options ?? ["", ""]);
  // "Add option" moves the cursor into the new field.
  const listRef = useRef<HTMLFieldSetElement>(null);
  const added = useRef(false);
  useEffect(() => {
    if (!added.current) return;
    added.current = false;
    listRef.current
      ?.querySelectorAll<HTMLInputElement>("input")
      .item(options.length - 1)
      ?.focus();
  }, [options.length]);
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const valid = question.trim().length > 0 && filled.length >= POLL_LIMITS.minOptions;

  const submit = (launch: boolean) => {
    if (!valid) return;
    onSubmit({ question: question.trim(), options: filled }, launch);
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit(actions.find((a) => a.primary)?.launch ?? false);
      }}
    >
      <label className="block">
        <span className={`${monoLabel} mb-1.5 block`}>Question</span>
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={POLL_LIMITS.question}
          placeholder="What should we cover next?"
          className={field}
          autoFocus
        />
      </label>
      <fieldset ref={listRef} className="space-y-2">
        <legend className={`${monoLabel} mb-1.5`}>
          Options · {options.length}/{POLL_LIMITS.maxOptions}
        </legend>
        {options.map((o, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-2 font-mono text-xs text-muted">
              {String.fromCharCode(65 + i)}
            </span>
            <input
              value={o}
              onChange={(e) => setOptions((os) => os.map((x, j) => (j === i ? e.target.value : x)))}
              maxLength={POLL_LIMITS.option}
              placeholder={`Option ${i + 1}`}
              aria-label={`Option ${i + 1}`}
              className={`${field} py-2.5`}
            />
            <button
              type="button"
              onClick={() => setOptions((os) => os.filter((_, j) => j !== i))}
              disabled={options.length <= POLL_LIMITS.minOptions}
              aria-label={`Remove option ${i + 1}`}
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-3 hover:text-fg disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <X />
            </button>
          </div>
        ))}
        {options.length < POLL_LIMITS.maxOptions && (
          <button
            type="button"
            onClick={() => {
              added.current = true;
              setOptions((os) => [...os, ""]);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-accent hover:bg-surface-2"
          >
            <Plus /> Add option
          </button>
        )}
      </fieldset>
      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        {onCancel && (
          <button type="button" onClick={onCancel} className={secondaryBtn}>
            Cancel
          </button>
        )}
        {actions.map((a) => (
          <button
            key={a.label}
            // The primary action is the form's submit button, so Enter in any field runs it.
            type={a.primary ? "submit" : "button"}
            disabled={!valid}
            onClick={a.primary ? undefined : () => submit(a.launch)}
            className={a.primary ? primaryBtn : secondaryBtn}
          >
            {a.label}
          </button>
        ))}
      </div>
    </form>
  );
}
