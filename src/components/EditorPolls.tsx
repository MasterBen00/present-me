import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { ClientMessage, Poll } from "../../shared/protocol";
import { POLL_LIMITS } from "../../shared/protocol";
import { sumVotes } from "../lib/audience";
import { springFast } from "../lib/motion";
import { BarChart, Pencil, Plus, Trash } from "./icons";
import { PollComposer, monoLabel } from "./PollParts";

const iconBtn =
  "inline-flex size-9 items-center justify-center rounded-full text-muted hover:bg-surface-3 hover:text-fg";

/** Prepare polls before presenting. They're launched from the presenter screen. */
export function EditorPolls({
  polls,
  send,
  connected,
}: {
  polls: Poll[];
  send: (m: ClientMessage) => void;
  connected: boolean;
}) {
  const [composing, setComposing] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const full = polls.length >= POLL_LIMITS.polls;

  return (
    <section className="space-y-3 rounded-[2rem] bg-surface-1 p-5 shadow-[0_0_0_1px_var(--line-2)]">
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500/20 to-signal-500/15 text-accent">
          <BarChart className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-bold text-fg">Polls</h2>
          <p className="text-sm text-muted">
            Prepare questions now, launch them live from the presenter screen.
          </p>
        </div>
        {!composing && (
          <button
            onClick={() => setComposing(true)}
            disabled={!connected || full}
            title={full ? `At most ${POLL_LIMITS.polls} polls` : undefined}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-surface-2 px-4 text-sm font-medium text-fg shadow-[0_0_0_1px_var(--line-2)] hover:bg-surface-3 disabled:opacity-40"
          >
            <Plus /> New poll
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {composing && (
          <motion.div
            key="composer"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={springFast}
            className="rounded-3xl bg-surface-1 p-4 shadow-[0_0_0_1px_var(--line-2)]"
          >
            <PollComposer
              actions={[{ label: "Save poll", launch: false, primary: true }]}
              onCancel={() => setComposing(false)}
              onSubmit={(input) => {
                send({ t: "poll:create", ...input });
                setComposing(false);
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {polls.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {polls.map((p) =>
            editing === p.id ? (
              <li
                key={p.id}
                className="rounded-3xl bg-surface-1 p-4 shadow-[0_0_0_1px_var(--line-2)] sm:col-span-2"
              >
                <PollComposer
                  initial={p}
                  actions={[{ label: "Save", launch: false, primary: true }]}
                  onCancel={() => setEditing(null)}
                  onSubmit={(input) => {
                    send({ t: "poll:edit", id: p.id, ...input });
                    setEditing(null);
                  }}
                />
              </li>
            ) : (
              <li
                key={p.id}
                className="flex items-start gap-2 rounded-2xl bg-surface-2 p-3 shadow-[0_0_0_1px_var(--line)]"
              >
                <div className="min-w-0 flex-1">
                  <p className={monoLabel}>
                    {p.status === "draft"
                      ? `Draft · ${p.options.length} options`
                      : `${p.status === "live" ? "Live" : "Closed"} · ${sumVotes(p.votes)} votes`}
                  </p>
                  <p className="mt-1 text-sm font-medium break-words text-fg">{p.question}</p>
                  <p className="mt-0.5 truncate text-xs text-muted">{p.options.join(" · ")}</p>
                </div>
                {p.status === "draft" && (
                  <button
                    onClick={() => setEditing(p.id)}
                    aria-label={`Edit "${p.question}"`}
                    className={iconBtn}
                  >
                    <Pencil />
                  </button>
                )}
                <button
                  onClick={() => send({ t: "poll:delete", id: p.id })}
                  aria-label={`Delete "${p.question}"`}
                  className={`${iconBtn} hover:!text-danger`}
                >
                  <Trash />
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      {!connected && <p className="text-xs text-warn">Reconnecting… polls can't be saved yet.</p>}
    </section>
  );
}
