import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import type { ClientMessage, Poll, PresenterMessage, QaState } from "../../shared/protocol";
import { byVotes, sumVotes, timeAgo } from "../lib/audience";
import { EASE_OUT, springFast } from "../lib/motion";
import type { Notice } from "../lib/useSession";
import {
  BarChart,
  Check,
  ChevronUp,
  Eye,
  EyeOff,
  MessageCircle,
  Pencil,
  Play,
  Plus,
  Star,
  Stop,
  Trash,
  X,
} from "./icons";
import { PollBars, PollComposer, monoLabel, primaryBtn, secondaryBtn } from "./PollParts";
import { Switch } from "./Switch";

export type AudienceTab = "polls" | "qa";

const tabBtn =
  "flex h-10 flex-1 items-center justify-center gap-2 rounded-full text-sm font-medium transition-colors";
const iconBtn =
  "inline-flex size-9 items-center justify-center rounded-full text-muted hover:bg-surface-3 hover:text-fg disabled:opacity-30 disabled:hover:bg-transparent";

const STATUS: Record<Poll["status"], { label: string; chip: string }> = {
  draft: { label: "Draft", chip: "bg-surface-3 text-fg-2" },
  live: { label: "Live", chip: "bg-rose-500/15 text-rose-600 dark:text-rose-300" },
  closed: { label: "Closed", chip: "bg-signal-500/15 text-signal-700 dark:text-signal-300" },
};

/** Presenter drawer: run polls and moderate audience questions. */
export function AudiencePanel({
  tab,
  setTab,
  onClose,
  polls,
  activePollId,
  qa,
  notice,
  send,
}: {
  tab: AudienceTab;
  setTab: (t: AudienceTab) => void;
  onClose: () => void;
  polls: Poll[];
  activePollId: string | null;
  qa: QaState;
  notice: Notice | null;
  send: (m: ClientMessage) => void;
}) {
  const live = polls.some((p) => p.status === "live");
  const open = qa.questions.filter((q) => !q.answered && !q.hidden).length;

  // Errors from the server (e.g. an invalid poll) show briefly at the bottom.
  const [dismissed, setDismissed] = useState<number | null>(() => notice?.id ?? null);
  const toast = notice && !notice.ok && notice.id !== dismissed ? notice : null;
  useEffect(() => {
    if (!notice || notice.ok) return;
    const t = setTimeout(() => setDismissed(notice.id), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  return (
    <motion.aside
      initial={{ opacity: 0, x: 24, filter: "blur(4px)" }}
      animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
      exit={{ opacity: 0, x: 16, transition: { duration: 0.15, ease: EASE_OUT } }}
      transition={springFast}
      aria-label="Audience"
      className="absolute top-[4.25rem] right-2 bottom-2 z-30 flex w-[min(27rem,calc(100%-1rem))] flex-col overflow-hidden rounded-3xl bg-elevated/95 shadow-[0_0_0_1px_var(--line-2),0_30px_80px_-24px_var(--shadow)] backdrop-blur-xl sm:top-[5.25rem] sm:right-5 sm:bottom-5"
    >
      <div className="flex items-center gap-2 p-2">
        <div role="tablist" className="flex flex-1 gap-1 rounded-full bg-surface-2 p-1">
          <button
            role="tab"
            aria-selected={tab === "polls"}
            onClick={() => setTab("polls")}
            className={`${tabBtn} ${tab === "polls" ? "bg-surface-4 text-fg" : "text-muted hover:text-fg"}`}
          >
            <BarChart /> Polls
            {live && <span className="size-1.5 animate-pulse rounded-full bg-rose-500" />}
          </button>
          <button
            role="tab"
            aria-selected={tab === "qa"}
            onClick={() => setTab("qa")}
            className={`${tabBtn} ${tab === "qa" ? "bg-surface-4 text-fg" : "text-muted hover:text-fg"}`}
          >
            <MessageCircle /> Q&amp;A
            {open > 0 && (
              <span className="rounded-full bg-brand-500 px-1.5 font-mono text-[10px] leading-4 text-white tabular-nums">
                {open}
              </span>
            )}
          </button>
        </div>
        <button onClick={onClose} aria-label="Close panel" className={iconBtn}>
          <X />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 [scrollbar-width:thin]">
        {tab === "polls" ? (
          <PollsTab polls={polls} activePollId={activePollId} send={send} />
        ) : (
          <QaTab qa={qa} send={send} />
        )}
      </div>

      <AnimatePresence>
        {toast && (
          <motion.p
            role="alert"
            key={toast.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            className="absolute inset-x-4 bottom-4 rounded-2xl bg-rose-500/15 px-4 py-2.5 text-center text-sm text-danger shadow-[0_0_0_1px_rgba(244,63,94,0.3)] backdrop-blur"
          >
            {toast.text}
          </motion.p>
        )}
      </AnimatePresence>
    </motion.aside>
  );
}

// ───────────────────────── Polls ─────────────────────────

function PollsTab({
  polls,
  activePollId,
  send,
}: {
  polls: Poll[];
  activePollId: string | null;
  send: (m: PresenterMessage) => void;
}) {
  const [composing, setComposing] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const active = polls.find((p) => p.id === activePollId);
  const others = polls.filter((p) => p.id !== activePollId).reverse();

  return (
    <div className="space-y-3">
      {active && <ActivePoll poll={active} send={send} />}

      {composing ? (
        <section className="rounded-3xl bg-surface-1 p-4 shadow-[0_0_0_1px_var(--line-2)]">
          <p className={`${monoLabel} mb-3`}>New poll</p>
          <PollComposer
            actions={[
              { label: "Save draft", launch: false },
              { label: "Launch now", launch: true, primary: true },
            ]}
            onCancel={() => setComposing(false)}
            onSubmit={(input, launch) => {
              send({ t: "poll:create", ...input, launch });
              setComposing(false);
            }}
          />
        </section>
      ) : (
        <button
          onClick={() => setComposing(true)}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line-3 text-sm font-medium text-fg-2 hover:border-brand-400 hover:bg-brand-500/5 hover:text-fg"
        >
          <Plus /> New poll
        </button>
      )}

      {others.length > 0 && (
        <section>
          <p className={`${monoLabel} mt-4 mb-2 px-1`}>All polls</p>
          <ul className="space-y-2">
            {others.map((p) =>
              editing === p.id ? (
                <li
                  key={p.id}
                  className="rounded-3xl bg-surface-1 p-4 shadow-[0_0_0_1px_var(--line-2)]"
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
                  className="rounded-2xl bg-surface-1 p-3 shadow-[0_0_0_1px_var(--line)]"
                >
                  <div className="flex items-start gap-2">
                    <button
                      onClick={() => setPeek(peek === p.id ? null : p.id)}
                      aria-expanded={peek === p.id}
                      className="min-w-0 flex-1 text-left"
                    >
                      <span className="flex items-center gap-2 text-xs text-muted">
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase ${STATUS[p.status].chip}`}
                        >
                          {STATUS[p.status].label}
                        </span>
                        {p.status !== "draft" && (
                          <span className="tabular-nums">{sumVotes(p.votes)} votes</span>
                        )}
                        <span>{p.options.length} options</span>
                      </span>
                      <span className="mt-1 block text-sm font-medium break-words text-fg">
                        {p.question}
                      </span>
                    </button>
                    <button
                      onClick={() => send({ t: "poll:launch", id: p.id })}
                      title={p.status === "draft" ? "Launch" : "Show again and reopen voting"}
                      aria-label={`Launch "${p.question}"`}
                      className={`${iconBtn} text-accent`}
                    >
                      <Play />
                    </button>
                    {p.status === "draft" && (
                      <button
                        onClick={() => setEditing(p.id)}
                        title="Edit"
                        aria-label={`Edit "${p.question}"`}
                        className={iconBtn}
                      >
                        <Pencil />
                      </button>
                    )}
                    <button
                      onClick={() => send({ t: "poll:delete", id: p.id })}
                      title="Delete"
                      aria-label={`Delete "${p.question}"`}
                      className={`${iconBtn} hover:!text-danger`}
                    >
                      <Trash />
                    </button>
                  </div>
                  {peek === p.id && (
                    <div className="mt-3">
                      <PollBars options={p.options} votes={p.votes} />
                    </div>
                  )}
                </li>
              ),
            )}
          </ul>
        </section>
      )}

      {!polls.length && !composing && (
        <p className="px-4 pt-6 text-center text-sm text-muted">
          Ask the room something. Polls you prepare in the editor show up here too.
        </p>
      )}
    </div>
  );
}

function ActivePoll({ poll, send }: { poll: Poll; send: (m: PresenterMessage) => void }) {
  const total = sumVotes(poll.votes);
  const isLive = poll.status === "live";
  return (
    <section className="relative overflow-hidden rounded-3xl bg-surface-1 p-4 shadow-[0_0_0_1px_var(--line-2)]">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-16 -right-10 size-48 rounded-full bg-gradient-to-br from-brand-500/25 to-signal-400/15 blur-3xl"
      />
      <div className="relative">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold tracking-widest uppercase ${STATUS[poll.status].chip}`}
          >
            {isLive && <span className="size-1.5 animate-pulse rounded-full bg-rose-500" />}
            {isLive ? "Live poll" : "Voting closed"}
          </span>
          <span className="font-mono text-xs text-muted tabular-nums">
            <motion.span
              key={total}
              initial={{ opacity: 0.4, y: -3 }}
              animate={{ opacity: 1, y: 0 }}
              className="inline-block font-semibold text-fg"
            >
              {total}
            </motion.span>{" "}
            {total === 1 ? "vote" : "votes"}
          </span>
        </div>
        <h3 className="mt-3 font-display text-lg leading-snug font-bold break-words text-fg">
          {poll.question}
        </h3>
        <div className="mt-3">
          <PollBars options={poll.options} votes={poll.votes} />
        </div>

        <div className="mt-4 space-y-3 border-t border-line pt-4">
          <Switch
            checked={poll.showResults}
            onChange={(show) => send({ t: "poll:results", id: poll.id, show })}
            label="Show results to viewers"
            hint={
              !poll.showResults
                ? "Only you see the counts."
                : isLive
                  ? "Viewers see the bars update live."
                  : "Viewers see the final results."
            }
          />
          <div className="flex flex-wrap gap-2">
            {isLive ? (
              <button onClick={() => send({ t: "poll:close", id: poll.id })} className={primaryBtn}>
                <Stop className="size-3.5" /> Close voting
              </button>
            ) : (
              <button
                onClick={() => send({ t: "poll:launch", id: poll.id })}
                className={secondaryBtn}
              >
                <Play className="size-3.5" /> Reopen voting
              </button>
            )}
            <button onClick={() => send({ t: "poll:dismiss" })} className={secondaryBtn}>
              <EyeOff /> Take off screen
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

// ───────────────────────── Q&A ─────────────────────────

type QaFilter = "open" | "answered" | "hidden";

function QaTab({ qa, send }: { qa: QaState; send: (m: PresenterMessage) => void }) {
  const [filter, setFilter] = useState<QaFilter>("open");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const groups = useMemo(() => {
    const sorted = [...qa.questions].sort(byVotes);
    return {
      open: sorted.filter((q) => !q.hidden && !q.answered),
      answered: sorted.filter((q) => !q.hidden && q.answered),
      hidden: sorted.filter((q) => q.hidden),
    };
  }, [qa.questions]);
  const highlighted = qa.questions.find((q) => q.id === qa.highlightId);
  const list = groups[filter];

  return (
    <div className="space-y-3">
      <section className="rounded-3xl bg-surface-1 p-4 shadow-[0_0_0_1px_var(--line-2)]">
        <Switch
          checked={qa.enabled}
          onChange={(enabled) => send({ t: "qa:toggle", enabled })}
          label="Take questions"
          hint={
            qa.enabled
              ? "Viewers can ask and upvote."
              : "Viewers see that Q&A is off. Existing questions stay."
          }
        />
      </section>

      <AnimatePresence initial={false}>
        {highlighted && (
          <motion.section
            key={highlighted.id}
            initial={{ opacity: 0, y: -6, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            transition={springFast}
            className="rounded-3xl bg-gradient-to-br from-brand-500/20 to-signal-500/10 p-4 shadow-[0_0_0_1.5px_var(--color-brand-400)]"
          >
            <p className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-widest text-accent uppercase">
              <Star className="size-3.5" /> On every screen
            </p>
            <p className="mt-2 text-base font-medium break-words whitespace-pre-wrap text-fg">
              {highlighted.text}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted">
                {highlighted.name || "Anonymous"} · {highlighted.votes} upvotes
              </span>
              <span className="flex-1" />
              {!highlighted.answered && (
                <button
                  onClick={() => {
                    send({ t: "qa:mark", id: highlighted.id, answered: true });
                    send({ t: "qa:highlight", id: null });
                  }}
                  className={`${secondaryBtn} h-9`}
                >
                  <Check /> Answered
                </button>
              )}
              <button
                onClick={() => send({ t: "qa:highlight", id: null })}
                className={`${secondaryBtn} h-9`}
              >
                <X /> Remove
              </button>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <div role="tablist" className="flex gap-1 rounded-full bg-surface-2 p-1">
        {(["open", "answered", "hidden"] as const).map((f) => (
          <button
            key={f}
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={`flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full text-xs font-medium capitalize ${
              filter === f ? "bg-surface-4 text-fg" : "text-muted hover:text-fg"
            }`}
          >
            {f}
            <span className="font-mono text-[10px] tabular-nums opacity-70">
              {groups[f].length}
            </span>
          </button>
        ))}
      </div>

      {list.length ? (
        <ul className="space-y-2">
          <AnimatePresence initial={false}>
            {list.map((q) => (
              <motion.li
                key={q.id}
                layout="position"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                transition={springFast}
                className={`flex gap-3 rounded-2xl p-3 shadow-[0_0_0_1px_var(--line)] ${
                  q.id === qa.highlightId ? "bg-brand-500/10" : "bg-surface-1"
                }`}
              >
                <span className="flex w-9 shrink-0 flex-col items-center rounded-xl bg-surface-2 py-1.5 text-fg">
                  <ChevronUp className="size-3.5 text-muted" />
                  <span className="font-mono text-sm font-semibold tabular-nums">{q.votes}</span>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm break-words whitespace-pre-wrap text-fg">{q.text}</p>
                  <p className="mt-1 text-xs text-muted">
                    {q.name || "Anonymous"} · {timeAgo(q.createdAt, now)}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {!q.hidden && (
                      <button
                        onClick={() =>
                          send({ t: "qa:highlight", id: q.id === qa.highlightId ? null : q.id })
                        }
                        aria-pressed={q.id === qa.highlightId}
                        className={`${chip} ${q.id === qa.highlightId ? "!bg-brand-500 !text-white" : ""}`}
                      >
                        <Star className="size-3.5" />
                        {q.id === qa.highlightId ? "On screen" : "Highlight"}
                      </button>
                    )}
                    {!q.hidden && (
                      <button
                        onClick={() => send({ t: "qa:mark", id: q.id, answered: !q.answered })}
                        className={chip}
                      >
                        <Check className="size-3.5" />
                        {q.answered ? "Reopen" : "Answered"}
                      </button>
                    )}
                    <button
                      onClick={() => send({ t: "qa:mark", id: q.id, hidden: !q.hidden })}
                      className={chip}
                    >
                      {q.hidden ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                      {q.hidden ? "Unhide" : "Hide"}
                    </button>
                  </div>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      ) : (
        <p className="px-4 pt-6 text-center text-sm text-muted">
          {filter === "open"
            ? qa.enabled
              ? "No questions yet. Viewers can ask from their screen."
              : "Turn on questions to let viewers ask."
            : filter === "answered"
              ? "Questions you mark answered collect here."
              : "Hidden questions are only visible to you."}
        </p>
      )}
    </div>
  );
}

const chip =
  "inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-xs font-medium text-fg-2 hover:bg-surface-3 hover:text-fg";
