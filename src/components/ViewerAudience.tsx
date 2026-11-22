import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import {
  QA_LIMITS,
  type ClientMessage,
  type PublicPoll,
  type QaState,
  type Question,
  type ViewerMine,
} from "../../shared/protocol";
import { byVotes, sumVotes, timeAgo } from "../lib/audience";
import { EASE_OUT, spring, springFast } from "../lib/motion";
import type { Notice } from "../lib/useSession";
import { BarChart, Check, ChevronUp, MessageCircle, Send, Star, X } from "./icons";
import { PollBars, monoLabel, primaryBtn } from "./PollParts";

type SetMine = (fn: (m: ViewerMine) => ViewerMine) => void;

const NAME_KEY = "pm:qa-name";
const loadName = () => {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
};
const saveName = (n: string) => {
  try {
    localStorage.setItem(NAME_KEY, n);
  } catch {
    /* ignore */
  }
};

const card =
  "bg-elevated/95 backdrop-blur-xl shadow-[0_0_0_1px_var(--line-2),0_30px_80px_-24px_var(--shadow)]";

// ───────────────────────── Poll ─────────────────────────

/**
 * The live poll, floating over the viewer screen: a bottom sheet on phones, a corner card on
 * larger screens. Can be folded into a pill; a new poll or newly shown results unfold it.
 */
export function ViewerPoll({
  poll,
  mine,
  setMine,
  send,
}: {
  poll: PublicPoll | null;
  mine: ViewerMine;
  setMine: SetMine;
  send: (m: ClientMessage) => void;
}) {
  // Folding remembers which poll state it hid: a new poll, reopened voting or newly shown
  // results unfold the card again.
  const viewKey = poll ? `${poll.id}:${poll.status}:${poll.results != null}` : "";
  const [foldedKey, setFoldedKey] = useState<string | null>(null);
  const folded = foldedKey === viewKey;
  const setFolded = (f: boolean) => setFoldedKey(f ? viewKey : null);

  const voted = poll ? mine.votes[poll.id] : undefined;
  const vote = (option: number) => {
    if (!poll || voted !== undefined || poll.status !== "live") return;
    setMine((m) => ({ ...m, votes: { ...m.votes, [poll.id]: option } }));
    send({ t: "poll:vote", id: poll.id, option });
  };

  return (
    <AnimatePresence mode="wait">
      {poll && folded && (
        <motion.button
          key="pill"
          onClick={() => setFolded(false)}
          initial={{ opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, transition: { duration: 0.12 } }}
          transition={springFast}
          className={`fixed right-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 inline-flex h-12 items-center gap-2 rounded-full px-4 text-sm font-semibold text-fg sm:right-6 sm:bottom-6 ${card}`}
        >
          {poll.status === "live" && (
            <span className="size-2 animate-pulse rounded-full bg-rose-500" />
          )}
          <BarChart className="size-4 text-accent" />
          {poll.status === "live" && voted === undefined
            ? "Vote in the poll"
            : poll.results
              ? "See poll results"
              : "Poll"}
        </motion.button>
      )}
      {poll && !folded && (
        <motion.section
          key={`card-${poll.id}`}
          role="dialog"
          aria-label="Live poll"
          initial={{ opacity: 0, y: 24, filter: "blur(6px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: 16, transition: { duration: 0.18, ease: EASE_OUT } }}
          transition={spring}
          className={`fixed inset-x-2 bottom-2 z-30 max-h-[80dvh] overflow-y-auto rounded-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[24rem] sm:pb-5 ${card}`}
        >
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold tracking-widest uppercase ${
                poll.status === "live"
                  ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                  : "bg-signal-500/15 text-signal-700 dark:text-signal-300"
              }`}
            >
              {poll.status === "live" && (
                <span className="size-1.5 animate-pulse rounded-full bg-rose-500" />
              )}
              {poll.status === "live" ? "Live poll" : "Poll closed"}
            </span>
            <span className="flex-1" />
            <button
              onClick={() => setFolded(true)}
              aria-label="Minimize poll"
              className="inline-flex size-9 items-center justify-center rounded-full text-muted hover:bg-surface-3 hover:text-fg"
            >
              <X />
            </button>
          </div>
          <h2 className="mt-3 font-display text-xl leading-snug font-bold break-words text-fg">
            {poll.question}
          </h2>

          <div className="mt-4">
            {poll.results ? (
              <PollBars options={poll.options} votes={poll.results} mine={voted} size="lg" />
            ) : poll.status === "live" && voted === undefined ? (
              <ul className="space-y-2">
                {poll.options.map((o, i) => (
                  <li key={i}>
                    <button
                      onClick={() => vote(i)}
                      className="flex min-h-13 w-full items-center gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-left font-medium text-fg shadow-[0_0_0_1px_var(--line)] hover:bg-brand-500/10 hover:shadow-[0_0_0_1.5px_var(--color-brand-400)] active:scale-[0.99]"
                    >
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-3 font-mono text-xs text-muted">
                        {String.fromCharCode(65 + i)}
                      </span>
                      <span className="min-w-0 flex-1 break-words">{o}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-2xl bg-surface-1 p-4 shadow-[0_0_0_1px_var(--line)]">
                {voted !== undefined && (
                  <p className="flex items-start gap-2 text-sm text-fg">
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-signal-500 text-white">
                      <Check className="size-3" />
                    </span>
                    <span>
                      You voted <span className="font-semibold">{poll.options[voted]}</span>
                    </span>
                  </p>
                )}
                <p className={`text-sm text-muted ${voted !== undefined ? "mt-2" : ""}`}>
                  {poll.status === "live"
                    ? "Results appear here if the presenter shares them."
                    : "Voting is closed. Results appear here if the presenter shares them."}
                </p>
              </div>
            )}
          </div>
          {poll.results && (
            <p className="mt-3 font-mono text-[11px] text-muted tabular-nums">
              {sumVotes(poll.results)} votes
              {poll.status === "live" ? " · updating live" : " · final"}
            </p>
          )}
        </motion.section>
      )}
    </AnimatePresence>
  );
}

// ───────────────────────── Highlighted question ─────────────────────────

/** The question the presenter put on every screen. */
export function HighlightedQuestion({ qa, className = "" }: { qa: QaState; className?: string }) {
  const q = qa.highlightId ? qa.questions.find((x) => x.id === qa.highlightId) : undefined;
  return (
    <AnimatePresence>
      {q && (
        <motion.div
          key={q.id}
          role="status"
          initial={{ opacity: 0, y: -10, filter: "blur(6px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -6, transition: { duration: 0.18, ease: EASE_OUT } }}
          transition={spring}
          className={`rounded-3xl bg-gradient-to-br from-brand-500/25 to-signal-500/15 p-4 shadow-[0_0_0_1.5px_var(--color-brand-400),0_24px_60px_-28px_rgb(124_108_255/0.9)] backdrop-blur-xl ${className}`}
        >
          <p className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-widest text-accent uppercase">
            <Star className="size-3.5" /> Now answering
          </p>
          <p className="mt-1.5 text-base leading-snug font-semibold break-words whitespace-pre-wrap text-fg sm:text-lg">
            {q.text}
          </p>
          <p className="mt-1 text-xs text-muted">
            {q.name || "Anonymous"} · {q.votes} {q.votes === 1 ? "upvote" : "upvotes"}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ───────────────────────── Q&A sheet ─────────────────────────

export function QaButton({
  qa,
  onClick,
  className = "",
}: {
  qa: QaState;
  onClick: () => void;
  className?: string;
}) {
  const count = qa.questions.filter((q) => !q.answered).length;
  return (
    <button onClick={onClick} className={className}>
      <MessageCircle /> Q&amp;A
      {qa.enabled ? (
        count > 0 && (
          <span className="rounded-full bg-brand-500 px-1.5 font-mono text-[10px] leading-4 text-white tabular-nums">
            {count}
          </span>
        )
      ) : (
        <span className="font-mono text-[10px] tracking-wider text-muted uppercase">off</span>
      )}
    </button>
  );
}

type Sort = "top" | "new";

/** Ask, browse and upvote questions. A right-hand drawer on desktop, a sheet on phones. */
export function QaSheet({
  open,
  onClose,
  qa,
  mine,
  setMine,
  send,
  notice,
}: {
  open: boolean;
  onClose: () => void;
  qa: QaState;
  mine: ViewerMine;
  setMine: SetMine;
  send: (m: ClientMessage) => void;
  notice: Notice | null;
}) {
  const [text, setText] = useState("");
  const [name, setName] = useState(loadName);
  const [sort, setSort] = useState<Sort>("top");
  const [pending, setPending] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 30_000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  // The server confirms (or refuses) each question; only clear the box once it's accepted.
  // Adjusted during render when a new notice arrives (no effect round trip).
  const [seenNotice, setSeenNotice] = useState(notice?.id);
  if (notice && notice.id !== seenNotice) {
    setSeenNotice(notice.id);
    if (pending) {
      setPending(false);
      if (notice.ok) setText("");
    }
  }

  const list = useMemo(() => {
    const qs = qa.questions.slice();
    if (sort === "new") qs.sort((a, b) => b.createdAt - a.createdAt);
    else qs.sort(byVotes);
    // Answered questions sink to the bottom.
    return [...qs.filter((q) => !q.answered), ...qs.filter((q) => q.answered)];
  }, [qa.questions, sort]);

  const left = QA_LIMITS.text - Array.from(text).length;
  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || left < 0 || !qa.enabled) return;
    const n = name.trim().slice(0, QA_LIMITS.name);
    saveName(n);
    setPending(true);
    send({ t: "qa:ask", text: t, name: n || undefined });
  };
  const upvote = (q: Question) => {
    if (!qa.enabled) return;
    const on = !mine.upvoted.includes(q.id);
    setMine((m) => ({
      ...m,
      upvoted: on ? [...m.upvoted, q.id] : m.upvoted.filter((x) => x !== q.id),
    }));
    send({ t: "qa:upvote", id: q.id, on });
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="scrim"
            aria-hidden
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="fixed inset-0 z-40 bg-black/40 sm:bg-black/20"
          />
          <motion.aside
            key="sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Audience Q&A"
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24, transition: { duration: 0.18, ease: EASE_OUT } }}
            transition={spring}
            className={`fixed inset-x-0 top-[8dvh] bottom-0 z-50 flex flex-col overflow-hidden rounded-t-3xl sm:inset-y-4 sm:right-4 sm:left-auto sm:w-[26rem] sm:rounded-3xl ${card}`}
          >
            <header className="flex items-center gap-2 px-5 pt-4 pb-3">
              <MessageCircle className="size-5 text-accent" />
              <h2 className="flex-1 font-display text-lg font-bold text-fg">Q&amp;A</h2>
              <button
                onClick={onClose}
                aria-label="Close Q&A"
                className="inline-flex size-10 items-center justify-center rounded-full text-muted hover:bg-surface-3 hover:text-fg"
              >
                <X />
              </button>
            </header>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))] [scrollbar-width:thin]">
              {qa.enabled ? (
                <form
                  onSubmit={ask}
                  className="space-y-2 rounded-3xl bg-surface-1 p-3 shadow-[0_0_0_1px_var(--line-2)]"
                >
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Ask the presenter something…"
                    aria-label="Your question"
                    rows={3}
                    className="w-full resize-none rounded-2xl bg-field px-4 py-3 text-base text-fg shadow-[0_0_0_1px_var(--line-2)] outline-none placeholder:text-subtle focus:shadow-[0_0_0_2px_var(--color-brand-400)] sm:text-sm"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={QA_LIMITS.name}
                      placeholder="Your name (optional)"
                      aria-label="Your name (optional)"
                      className="h-11 min-w-0 flex-1 rounded-full bg-field px-4 text-base text-fg shadow-[0_0_0_1px_var(--line-2)] outline-none placeholder:text-subtle focus:shadow-[0_0_0_2px_var(--color-brand-400)] sm:text-sm"
                    />
                    <button
                      type="submit"
                      disabled={!text.trim() || left < 0 || pending}
                      className={primaryBtn}
                    >
                      <Send /> Send
                    </button>
                  </div>
                  <p
                    className={`px-1 text-right font-mono text-[11px] tabular-nums ${left < 0 ? "text-danger" : left < 40 ? "text-warn" : "text-subtle"}`}
                  >
                    {left}
                  </p>
                </form>
              ) : (
                <div className="rounded-3xl bg-surface-1 p-5 text-center shadow-[0_0_0_1px_var(--line-2)]">
                  <span className="mx-auto mb-3 flex size-11 items-center justify-center rounded-full bg-surface-3 text-muted">
                    <MessageCircle className="size-5" />
                  </span>
                  <p className="font-semibold text-fg">Q&amp;A is off</p>
                  <p className="mt-1 text-sm text-muted">
                    The presenter isn't taking questions right now. Check back later.
                  </p>
                </div>
              )}

              {list.length > 0 && (
                <section>
                  <div className="mb-2 flex items-center justify-between px-1">
                    <p className={monoLabel}>
                      {list.length} {list.length === 1 ? "question" : "questions"}
                    </p>
                    <div role="tablist" className="flex gap-1 rounded-full bg-surface-2 p-0.5">
                      {(["top", "new"] as const).map((s) => (
                        <button
                          key={s}
                          role="tab"
                          aria-selected={sort === s}
                          onClick={() => setSort(s)}
                          className={`h-7 rounded-full px-3 text-xs font-medium ${
                            sort === s ? "bg-surface-4 text-fg" : "text-muted hover:text-fg"
                          }`}
                        >
                          {s === "top" ? "Top" : "Newest"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <ul className="space-y-2">
                    <AnimatePresence initial={false}>
                      {list.map((q) => {
                        const up = mine.upvoted.includes(q.id);
                        return (
                          <motion.li
                            key={q.id}
                            layout="position"
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: q.answered ? 0.6 : 1, y: 0 }}
                            exit={{ opacity: 0, transition: { duration: 0.12 } }}
                            transition={springFast}
                            className={`flex gap-3 rounded-2xl p-3 shadow-[0_0_0_1px_var(--line)] ${
                              q.id === qa.highlightId ? "bg-brand-500/12" : "bg-surface-1"
                            }`}
                          >
                            <button
                              onClick={() => upvote(q)}
                              disabled={!qa.enabled}
                              aria-pressed={up}
                              aria-label={`${up ? "Remove upvote" : "Upvote"} (${q.votes})`}
                              className={`flex w-11 shrink-0 flex-col items-center justify-center rounded-xl py-1.5 disabled:opacity-50 ${
                                up
                                  ? "bg-gradient-to-br from-brand-500 to-signal-500 text-white"
                                  : "bg-surface-2 text-fg hover:bg-surface-3"
                              }`}
                            >
                              <ChevronUp className="size-4" />
                              <span className="font-mono text-sm font-semibold tabular-nums">
                                {q.votes}
                              </span>
                            </button>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm break-words whitespace-pre-wrap text-fg">
                                {q.text}
                              </p>
                              <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                                <span>{q.name || "Anonymous"}</span>
                                <span>· {timeAgo(q.createdAt, now)}</span>
                                {q.answered && (
                                  <span className="inline-flex items-center gap-1 text-ok">
                                    <Check className="size-3" /> Answered
                                  </span>
                                )}
                                {q.id === qa.highlightId && (
                                  <span className="inline-flex items-center gap-1 text-accent">
                                    <Star className="size-3" /> On screen
                                  </span>
                                )}
                              </p>
                            </div>
                          </motion.li>
                        );
                      })}
                    </AnimatePresence>
                  </ul>
                </section>
              )}
              {!list.length && qa.enabled && (
                <p className="px-6 pt-4 text-center text-sm text-muted">
                  No questions yet. Be the first to ask.
                </p>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

// ───────────────────────── Toast ─────────────────────────

/** Short result message ("Question sent", "Slow down…"). */
export function NoticeToast({ notice }: { notice: Notice | null }) {
  const [dismissed, setDismissed] = useState<number | null>(() => notice?.id ?? null);
  const shown = notice && notice.id !== dismissed ? notice : null;
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setDismissed(notice.id), 3000);
    return () => clearTimeout(t);
  }, [notice]);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex justify-center px-4">
      <AnimatePresence>
        {shown && (
          <motion.p
            key={shown.id}
            role={shown.ok ? "status" : "alert"}
            initial={{ opacity: 0, y: -8, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            transition={springFast}
            className={`rounded-full px-4 py-2 text-sm font-medium backdrop-blur-xl ${
              shown.ok
                ? "bg-elevated/95 text-fg shadow-[0_0_0_1px_var(--line-2),0_12px_32px_-12px_var(--shadow)]"
                : "bg-rose-500/15 text-danger shadow-[0_0_0_1px_rgba(244,63,94,0.3)]"
            }`}
          >
            {shown.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
