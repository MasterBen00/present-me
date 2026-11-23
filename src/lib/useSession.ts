import { useCallback, useEffect, useRef, useState } from "react";
import { WS_PROTOCOL } from "../../shared/protocol";
import type {
  ClientMessage,
  InkOp,
  InkStroke,
  LiveState,
  Poll,
  PublicPoll,
  QaState,
  Question,
  ServerMessage,
  SessionMeta,
  ViewerMine,
} from "../../shared/protocol";
import { applyInk } from "./ink";
import { getViewerId } from "./storage";

const EMPTY_QA: QaState = { enabled: true, highlightId: null, questions: [] };
const EMPTY_MINE: ViewerMine = { votes: {}, upvoted: [] };

const upsert = (qs: Question[], q: Question) => {
  const i = qs.findIndex((x) => x.id === q.id);
  if (i < 0) return [...qs, q];
  const next = qs.slice();
  next[i] = q;
  return next;
};

export interface Notice {
  ok: boolean;
  text: string;
  /** Changes on every notice, so the same text shows again. */
  id: number;
}

export interface SessionConn {
  meta: SessionMeta | null;
  state: LiveState | null;
  viewers: number;
  role: "presenter" | "viewer" | null;
  /** serverNow - Date.now() (ms). */
  offset: number;
  ended: { deleted: boolean } | null;
  connected: boolean;
  send: (m: ClientMessage) => void;
  setMeta: (m: SessionMeta) => void;
  /** Marker strokes on the current slide. */
  ink: InkStroke[];
  /** Presenter: apply an ink op locally and send it to viewers. */
  drawInk: (op: InkOp) => void;
  /** Presenter: every poll. */
  polls: Poll[];
  /** Presenter: the poll on viewers' screens. */
  activePollId: string | null;
  /** Viewer: the poll on screen. */
  poll: PublicPoll | null;
  qa: QaState;
  /** Viewer: own poll votes and upvotes. */
  mine: ViewerMine;
  /** Last result message from the server (question sent, rate limited...). */
  notice: Notice | null;
  /** Viewer: record a vote or upvote right away, before the server confirms it. */
  setMine: (fn: (m: ViewerMine) => ViewerMine) => void;
}

export function useSession(code: string, token: string | null): SessionConn {
  const [meta, setMeta] = useState<SessionMeta | null>(null);
  const [state, setState] = useState<LiveState | null>(null);
  const [viewers, setViewers] = useState(0);
  const [role, setRole] = useState<"presenter" | "viewer" | null>(null);
  const [offset, setOffset] = useState(0);
  const [ended, setEnded] = useState<{ deleted: boolean } | null>(null);
  const [connected, setConnected] = useState(false);
  const [ink, setInk] = useState<InkStroke[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [activePollId, setActivePollId] = useState<string | null>(null);
  const [poll, setPoll] = useState<PublicPoll | null>(null);
  const [qa, setQa] = useState<QaState>(EMPTY_QA);
  const [mine, setMine] = useState<ViewerMine>(EMPTY_MINE);
  const [notice, setNotice] = useState<Notice | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let stop = false;
    let attempt = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;
    // Only a deleted session is final. An ended one stays connected: its owner can reopen it.
    let deleted = false;

    const connect = () => {
      if (stop) return;
      const vid = encodeURIComponent(getViewerId());
      const url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/${code}?vid=${vid}`;
      const ws = new WebSocket(url, token ? [WS_PROTOCOL, token] : [WS_PROTOCOL]);
      wsRef.current = ws;
      ws.onopen = () => {
        attempt = 0;
        setConnected(true);
        ping = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN)
            ws.send(JSON.stringify({ t: "ping", at: Date.now() }));
        }, 20000);
      };
      ws.onmessage = (ev) => {
        let m: ServerMessage;
        try {
          m = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        switch (m.t) {
          case "hello":
            setInk(m.ink ?? []);
            setRole(m.role);
            setMeta(m.meta);
            setState(m.state);
            setViewers(m.viewers);
            setOffset(m.now - Date.now());
            setEnded(m.meta.ended ? { deleted: false } : null);
            // Older servers don't send these.
            setPolls(m.polls ?? []);
            setActivePollId(m.activePollId ?? null);
            setPoll(m.poll ?? null);
            setQa(m.qa ?? EMPTY_QA);
            setMine(m.mine ?? EMPTY_MINE);
            break;
          case "polls":
            setPolls(m.polls);
            setActivePollId(m.activePollId);
            break;
          case "poll":
            setPoll(m.poll);
            break;
          case "qa:state":
            setQa((q) => ({ ...q, enabled: m.enabled, highlightId: m.highlightId }));
            break;
          case "question":
            setQa((q) => ({ ...q, questions: upsert(q.questions, m.question) }));
            break;
          case "question:remove":
            setQa((q) => ({ ...q, questions: q.questions.filter((x) => x.id !== m.id) }));
            break;
          case "mine":
            setMine(m.mine);
            break;
          case "notice":
            setNotice({ ok: m.ok, text: m.text, id: Date.now() + Math.random() });
            break;
          case "state":
            setState(m.state);
            setOffset(m.now - Date.now());
            break;
          case "meta":
            setMeta(m.meta);
            // The owner reopened it.
            if (!m.meta.ended && !deleted) setEnded(null);
            break;
          case "viewers":
            setViewers(m.count);
            break;
          case "ended":
            deleted = m.deleted;
            setEnded({ deleted: m.deleted });
            break;
          case "ink":
            setInk((s) => applyInk(s, m));
            break;
          case "pong":
            setOffset(m.now - Date.now());
            break;
        }
      };
      ws.onclose = () => {
        clearInterval(ping);
        // A socket from a torn-down effect (StrictMode, code/token change) closes late:
        // it must not mark the newer, open connection as disconnected.
        if (stop) return;
        setConnected(false);
        if (deleted) return;
        const delay = Math.min(10000, 500 * 2 ** attempt++);
        retry = setTimeout(connect, delay);
      };
      ws.onerror = () => ws.close();
    };
    connect();
    return () => {
      stop = true;
      clearTimeout(retry);
      clearInterval(ping);
      wsRef.current?.close();
    };
  }, [code, token]);

  const send = useCallback((m: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  }, []);

  const drawInk = useCallback(
    (op: InkOp) => {
      setInk((s) => applyInk(s, op));
      send({ t: "ink", ...op });
    },
    [send],
  );

  return {
    meta,
    state,
    viewers,
    role,
    offset,
    ended,
    connected,
    send,
    setMeta,
    ink,
    drawInk,
    polls,
    activePollId,
    poll,
    qa,
    mine,
    notice,
    setMine,
  };
}
