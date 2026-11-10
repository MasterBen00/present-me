import { useCallback, useEffect, useRef, useState } from "react";
import { WS_PROTOCOL } from "../../shared/protocol";
import type {
  ClientMessage,
  InkOp,
  InkStroke,
  LiveState,
  ServerMessage,
  SessionMeta,
} from "../../shared/protocol";
import { applyInk } from "./ink";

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
      const url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/${code}`;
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
        setConnected(false);
        if (stop || deleted) return;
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

  return { meta, state, viewers, role, offset, ended, connected, send, setMeta, ink, drawInk };
}
