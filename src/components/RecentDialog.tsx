import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef } from "react";
import { api, ApiError } from "../lib/api";
import { EASE_OUT, spring, springFast } from "../lib/motion";
import { navigate } from "../lib/nav";
import {
  clearRecent,
  forgetRecent,
  type RecentItem,
  refreshRecent,
  useRecent,
} from "../lib/recent";
import { getToken } from "../lib/storage";
import { Eye, Monitor, X } from "./icons";

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
function relative(ms: number): string {
  const diff = ms - Date.now();
  const abs = Math.abs(diff);
  if (abs < 60_000) return rtf.format(Math.round(diff / 1000), "second");
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), "minute");
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), "hour");
  return rtf.format(Math.round(diff / 86_400_000), "day");
}

/** Opens as presenter only while this browser still holds the presenter key. */
const hrefFor = (i: RecentItem) =>
  i.role === "presenter" && getToken(i.code) ? `/p/${i.code}` : `/v/${i.code}`;

/**
 * Presentations this browser opened recently. Expired ones never show (filtered on read);
 * on open, each item is re-checked with the server so early deletions drop out too.
 */
export function RecentDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const items = useRecent();
  const closeRef = useRef<HTMLButtonElement>(null);
  // Read through a ref so the check runs once per open, not again as items get pruned.
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  });

  // Validate against the server each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    let dead = false;
    for (const item of itemsRef.current) {
      api.get(item.code).then(
        (meta) => !dead && refreshRecent(meta),
        (e) => {
          if (!dead && e instanceof ApiError && (e.status === 404 || e.status === 410))
            forgetRecent(item.code);
        },
      );
    }
    return () => {
      dead = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="recent-title"
            initial={{ opacity: 0, y: 16, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: 8, filter: "blur(2px)", transition: { duration: 0.12 } }}
            transition={spring}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[80vh] w-full max-w-md flex-col rounded-t-3xl bg-elevated shadow-[0_0_0_1px_var(--line-2),0_24px_48px_-12px_var(--shadow)] sm:rounded-3xl"
          >
            <header className="flex items-center gap-3 px-5 pt-5 pb-3">
              <h2 id="recent-title" className="flex-1 text-lg font-semibold text-fg">
                Recent presentations
              </h2>
              <button
                ref={closeRef}
                onClick={onClose}
                aria-label="Close"
                className="inline-flex size-9 items-center justify-center rounded-xl text-muted hover:bg-surface-3 hover:text-fg"
              >
                <X />
              </button>
            </header>

            {items.length === 0 ? (
              <div className="px-5 pt-4 pb-8 text-center">
                <p className="text-fg-2">Nothing here yet</p>
                <p className="mt-1 text-sm text-muted">
                  Presentations you create or join show up here until they expire.
                </p>
              </div>
            ) : (
              <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 pb-2">
                <AnimatePresence initial={false} mode="popLayout">
                  {items.map((i) => {
                    const presenter = i.role === "presenter" && !!getToken(i.code);
                    return (
                      <motion.li
                        key={i.code}
                        layout="position"
                        exit={{
                          opacity: 0,
                          scale: 0.98,
                          filter: "blur(2px)",
                          transition: { duration: 0.15 },
                        }}
                        transition={springFast}
                        className="group flex items-center gap-1 rounded-2xl hover:bg-surface-2"
                      >
                        <button
                          onClick={() => {
                            onClose();
                            navigate(hrefFor(i));
                          }}
                          className="flex min-w-0 flex-1 items-center gap-3 p-2.5 text-left"
                        >
                          <span
                            className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${
                              presenter
                                ? "bg-gradient-to-br from-indigo-500 to-violet-500 text-white"
                                : "bg-surface-3 text-fg-2"
                            }`}
                          >
                            {presenter ? <Monitor /> : <Eye />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-fg">{i.title}</span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                              <span className="font-mono tracking-wider text-fg-2">{i.code}</span>
                              <span>{presenter ? "Presenter" : "Viewer"}</span>
                              <span>· opened {relative(i.openedAt)}</span>
                            </span>
                          </span>
                          <span className="hidden shrink-0 text-right text-[11px] text-subtle sm:block">
                            {i.ended ? "Ended" : `Expires ${relative(i.expiresAt)}`}
                          </span>
                        </button>
                        <button
                          onClick={() => forgetRecent(i.code)}
                          aria-label={`Remove ${i.title} from recent`}
                          title="Remove from list"
                          className="mr-1.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-subtle opacity-100 hover:bg-surface-3 hover:text-fg sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                        >
                          <X className="size-3.5" />
                        </button>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            )}

            <footer className="flex items-center gap-3 border-t border-line px-5 py-3 text-xs text-subtle">
              <span className="flex-1">Saved only in this browser.</span>
              {items.length > 0 && (
                <button onClick={clearRecent} className="font-medium text-muted hover:text-danger">
                  Clear all
                </button>
              )}
            </footer>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
