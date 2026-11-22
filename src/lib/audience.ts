import type { Question } from "../../shared/protocol";

export const sumVotes = (votes: number[]) => votes.reduce((a, b) => a + b, 0);

/** Most upvoted first, then oldest first. */
export const byVotes = (a: Question, b: Question) => b.votes - a.votes || a.createdAt - b.createdAt;

/** "just now", "3m ago", "2h ago". */
export function timeAgo(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.round(m / 60)}h ago`;
}
