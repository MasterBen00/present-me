import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { swap } from "../lib/motion";
import { Check, Copy } from "./icons";

/** Copies text and confirms with a short icon + label swap (a silent copy is easy to miss). */
export function CopyButton({
  text,
  label,
  className = "",
}: {
  text: string;
  label: string;
  className?: string;
}) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => setDone(false), 1500);
        } catch {
          window.prompt("Copy this:", text);
        }
      }}
      className={`inline-flex items-center rounded-lg bg-surface-1 px-3 py-1.5 text-sm text-fg-2 hover:bg-surface-3 ${className}`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={done ? "done" : "idle"}
          {...swap}
          className={`flex items-center gap-1.5 ${done ? "text-ok" : ""}`}
        >
          {done ? <Check /> : <Copy />}
          {done ? "Copied" : label}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
