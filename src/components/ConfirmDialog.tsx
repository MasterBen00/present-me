import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef } from "react";
import { EASE_OUT, spring } from "../lib/motion";

export interface ConfirmOptions {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
}

/**
 * Replaces window.confirm for rare, consequential actions (end, delete).
 * Rare → a soft entrance is fine; the exit is quicker and smaller than the enter.
 */
export function ConfirmDialog({
  open,
  options,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  options: ConfirmOptions | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCancel();
      }
    };
    // Capture so the presenter's slide shortcuts don't fire while the dialog is open.
    const block = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "Tab" && e.key !== "Enter") e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keydown", block, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keydown", block, true);
    };
  }, [open, onCancel]);

  return (
    <AnimatePresence>
      {open && options && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          onClick={onCancel}
        >
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            aria-describedby="confirm-body"
            initial={{ opacity: 0, scale: 0.96, y: 8, filter: "blur(4px)" }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.98, filter: "blur(2px)", transition: { duration: 0.12 } }}
            transition={spring}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-elevated p-5 shadow-[0_0_0_1px_var(--line-2),0_24px_48px_-12px_var(--shadow)]"
          >
            <h2 id="confirm-title" className="text-lg font-semibold text-fg">
              {options.title}
            </h2>
            <p id="confirm-body" className="mt-2 text-sm text-muted">
              {options.body}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg bg-surface-1 px-4 py-2 text-sm text-fg-2 hover:bg-surface-3"
              >
                Cancel
              </button>
              <button
                ref={confirmRef}
                type="button"
                onClick={onConfirm}
                className={`rounded-lg px-4 py-2 text-sm font-medium text-fg ${
                  options.danger
                    ? "bg-rose-600 hover:bg-rose-500"
                    : "bg-gradient-to-r from-brand-500 via-[#5b8cff] to-signal-500 hover:brightness-110"
                }`}
              >
                {options.confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
