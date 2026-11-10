import { DurableObject } from "cloudflare:workers";
import {
  INK_COLORS,
  INK_LIMITS,
  INK_TOOLS,
  MAX_ITEMS,
  WS_PROTOCOL,
  orientationOf,
  type ClientMessage,
  type DeckItem,
  type InkOp,
  type InkPoint,
  type InkStroke,
  type LiveState,
  type ServerMessage,
  type SessionMeta,
  type UpdateSessionRequest,
} from "../shared/protocol";
import type { Env } from "./env";
import { itemKey, purgePrefix } from "./r2";

type Role = "presenter" | "viewer";

export type MetaResult =
  | { status: "ok"; meta: SessionMeta }
  | { status: "missing" }
  | { status: "gone" };

const initialState = (): LiveState => ({
  itemIndex: 0,
  page: 1,
  media: { playing: false, time: 0, updatedAt: Date.now() },
  pointer: null,
});

/**
 * One instance per viewer code (idFromName(code)).
 * Holds the deck manifest and the live state, fans out WebSocket messages (hibernation API),
 * and deletes everything when its alarm fires at expiry.
 *
 * After a purge a tombstone is kept so the code is never handed out again: a reused code would
 * make the old admin link (derived from the code) valid for the new session.
 */
export class Session extends DurableObject<Env> {
  private meta: SessionMeta | null = null;
  private state: LiveState = initialState();
  private tombstone = false;
  /** Marker strokes on the current slide. */
  private ink: InkStroke[] = [];
  private inkSave: ReturnType<typeof setTimeout> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => {
      this.tombstone = Boolean(await ctx.storage.get("tombstone"));
      this.meta = (await ctx.storage.get<SessionMeta>("meta")) ?? null;
      this.state = (await ctx.storage.get<LiveState>("state")) ?? initialState();
      this.state.pointer = null;
      this.ink = (await ctx.storage.get<InkStroke[]>("ink")) ?? [];
    });
  }

  // ---------- RPC ----------

  /** Returns false if the code is taken (or was used before). */
  async init(meta: SessionMeta): Promise<boolean> {
    if (this.meta || this.tombstone) return false;
    this.meta = meta;
    this.state = initialState();
    await this.ctx.storage.put({ meta, state: this.state });
    await this.ctx.storage.setAlarm(meta.expiresAt);
    return true;
  }

  async getMeta(): Promise<MetaResult> {
    if (this.tombstone) return { status: "gone" };
    if (!this.meta) return { status: "missing" };
    if (Date.now() >= this.meta.expiresAt) {
      await this.purge();
      return { status: "gone" };
    }
    return { status: "ok", meta: this.meta };
  }

  async getItem(id: string): Promise<DeckItem | null> {
    return this.meta?.items.find((i) => i.id === id) ?? null;
  }

  async addItem(item: DeckItem): Promise<{ ok: true } | { ok: false; error: string }> {
    const meta = this.requireMeta();
    if (meta.items.length >= MAX_ITEMS)
      return { ok: false, error: `A deck can hold at most ${MAX_ITEMS} items` };
    meta.items.push(item);
    await this.saveMeta();
    return { ok: true };
  }

  async updateItem(id: string, patch: Partial<DeckItem>): Promise<DeckItem | null> {
    const meta = this.requireMeta();
    const item = meta.items.find((i) => i.id === id);
    if (!item) return null;
    Object.assign(item, patch, { id: item.id, type: item.type });
    await this.saveMeta();
    return item;
  }

  async removeItem(id: string): Promise<SessionMeta | null> {
    const meta = this.requireMeta();
    const idx = meta.items.findIndex((i) => i.id === id);
    if (idx < 0) return null;
    const currentId = meta.items[this.state.itemIndex]?.id;
    meta.items.splice(idx, 1);
    await this.env.BUCKET.delete(itemKey(meta.code, id));
    await this.followItem(currentId === id ? undefined : currentId, idx);
    await this.saveMeta();
    return meta;
  }

  async updateSession(patch: UpdateSessionRequest): Promise<SessionMeta | { error: string }> {
    const meta = this.requireMeta();
    if (typeof patch.title === "string")
      meta.title = patch.title.trim().slice(0, 120) || "Untitled presentation";
    if (typeof patch.deleteOnEnd === "boolean") meta.deleteOnEnd = patch.deleteOnEnd;
    if (patch.orientation === "landscape" || patch.orientation === "portrait") {
      // Ink is normalized to the stage, so it would be distorted on a reshaped one.
      if (patch.orientation !== orientationOf(meta)) this.clearInk();
      meta.orientation = patch.orientation;
    }
    if (Array.isArray(patch.order)) {
      const byId = new Map(meta.items.map((i) => [i.id, i]));
      if (patch.order.length !== meta.items.length || !patch.order.every((id) => byId.has(id))) {
        return { error: "order must list every item id exactly once" };
      }
      const currentId = meta.items[this.state.itemIndex]?.id;
      meta.items = patch.order.map((id) => byId.get(id)!);
      await this.followItem(currentId, 0);
    }
    await this.saveMeta();
    return meta;
  }

  /** Ends the presentation. Purges right away when the presenter chose delete-on-end. */
  async end(): Promise<{ deleted: boolean }> {
    const meta = this.requireMeta();
    if (meta.deleteOnEnd) {
      await this.purge();
      return { deleted: true };
    }
    meta.ended = true;
    await this.saveMeta();
    this.broadcast({ t: "ended", deleted: false });
    return { deleted: false };
  }

  /** Reopens an ended (not deleted) session. Viewers still connected pick it up from the meta. */
  async reopen(): Promise<SessionMeta> {
    const meta = this.requireMeta();
    if (!meta.ended) return meta;
    meta.ended = false;
    await this.saveMeta();
    return meta;
  }

  async destroy(): Promise<void> {
    await this.purge();
  }

  // ---------- Alarm ----------

  async alarm(): Promise<void> {
    if (this.meta && Date.now() < this.meta.expiresAt) {
      await this.ctx.storage.setAlarm(this.meta.expiresAt);
      return;
    }
    await this.purge();
  }

  // ---------- WebSockets ----------

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    const result = await this.getMeta();
    if (result.status !== "ok") return new Response("Session not found", { status: 404 });

    const role: Role = request.headers.get("X-Role") === "presenter" ? "presenter" : "viewer";
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server, [role]);

    this.send(server, {
      t: "hello",
      role,
      meta: result.meta,
      state: this.state,
      ink: this.ink,
      viewers: this.viewerCount(),
      now: Date.now(),
    });
    this.broadcastViewers();

    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { "Sec-WebSocket-Protocol": WS_PROTOCOL },
    });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== "string" || raw.length > 16_384) return;
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      return;
    }
    if (msg.t === "ping") {
      this.send(ws, { t: "pong", at: Number(msg.at) || 0, now: Date.now() });
      return;
    }
    // Only presenters can drive the session.
    if (!this.ctx.getTags(ws).includes("presenter") || !this.meta) return;

    switch (msg.t) {
      case "goto": {
        const items = this.meta.items;
        if (!items.length) return;
        const itemIndex = clampInt(msg.itemIndex, 0, items.length - 1);
        const pages = items[itemIndex].pages;
        const page = clampInt(msg.page, 1, pages > 0 ? pages : 10_000);
        // Ink belongs to a slide: a new slide starts clean.
        if (itemIndex !== this.state.itemIndex || page !== this.state.page) this.clearInk();
        this.state = {
          ...this.state,
          itemIndex,
          page,
          media: { playing: false, time: 0, updatedAt: Date.now() },
        };
        await this.ctx.storage.put("state", this.state);
        break;
      }
      case "media": {
        const time = Number(msg.time);
        this.state = {
          ...this.state,
          media: {
            playing: Boolean(msg.playing),
            time: Number.isFinite(time) && time >= 0 ? time : 0,
            updatedAt: Date.now(),
          },
        };
        await this.ctx.storage.put("state", this.state);
        break;
      }
      case "pointer": {
        // Ephemeral: not persisted.
        this.state = {
          ...this.state,
          pointer: "hide" in msg ? null : { x: clamp01(msg.x), y: clamp01(msg.y) },
        };
        break;
      }
      case "ink": {
        const op = this.applyInk(msg);
        // Relay to everyone else; the presenter already drew it locally.
        if (op) this.broadcast({ t: "ink", ...op }, ws);
        return;
      }
      default:
        return;
    }
    this.broadcast({ t: "state", state: this.state, now: Date.now() });
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, "closing");
    } catch {
      // already closed
    }
    this.broadcastViewers(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.broadcastViewers(ws);
  }

  // ---------- helpers ----------

  private requireMeta(): SessionMeta {
    if (!this.meta) throw new Error("Session not initialized");
    return this.meta;
  }

  private async saveMeta(): Promise<void> {
    await this.ctx.storage.put({ meta: this.meta!, state: this.state });
    this.broadcast({ t: "meta", meta: this.meta! });
    this.broadcast({ t: "state", state: this.state, now: Date.now() });
  }

  /** Keeps the live slide on the same item after reorder/removal. */
  private async followItem(currentId: string | undefined, fallbackIndex: number): Promise<void> {
    const items = this.meta!.items;
    const idx = currentId ? items.findIndex((i) => i.id === currentId) : -1;
    if (idx >= 0) {
      this.state.itemIndex = idx;
    } else {
      this.state.itemIndex = Math.max(0, Math.min(fallbackIndex, items.length - 1));
      this.state.page = 1;
      this.state.media = { playing: false, time: 0, updatedAt: Date.now() };
      this.clearInk();
    }
  }

  private async purge(): Promise<void> {
    // Drop ink and any pending save so it can't rewrite storage after the purge.
    if (this.inkSave) clearTimeout(this.inkSave);
    this.inkSave = null;
    this.ink = [];
    const code = this.meta?.code;
    this.broadcast({ t: "ended", deleted: true });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(1000, "Session deleted");
      } catch {
        // ignore
      }
    }
    if (code) await purgePrefix(this.env.BUCKET, code);
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.put("tombstone", { purgedAt: Date.now() });
    this.meta = null;
    this.tombstone = true;
    this.state = initialState();
  }

  /** Validates and applies an ink op. Returns the sanitized op to relay, or null to drop it. */
  private applyInk(msg: InkOp): InkOp | null {
    switch (msg.op) {
      case "add": {
        const s = msg.stroke;
        if (!s || typeof s.id !== "string" || s.id.length > 32) return null;
        if (!(INK_TOOLS as readonly string[]).includes(s.tool)) return null;
        if (!(INK_COLORS as readonly string[]).includes(s.color)) return null;
        if (this.ink.length >= INK_LIMITS.strokes || this.ink.some((x) => x.id === s.id))
          return null;
        const stroke: InkStroke = { id: s.id, tool: s.tool, color: s.color, pts: cleanPts(s.pts) };
        this.ink.push(stroke);
        this.saveInk(true);
        return { op: "add", stroke };
      }
      case "pts": {
        const stroke = this.ink.find((x) => x.id === msg.id);
        if (!stroke) return null;
        const room = INK_LIMITS.pointsPerStroke - stroke.pts.length;
        const pts = cleanPts(msg.pts).slice(0, Math.max(0, room));
        if (!pts.length) return null;
        stroke.pts.push(...pts);
        this.saveInk(false);
        return { op: "pts", id: stroke.id, pts };
      }
      case "undo":
        if (!this.ink.length) return null;
        this.ink.pop();
        this.saveInk(true);
        return { op: "undo" };
      case "clear":
        this.clearInk(false);
        return { op: "clear" };
      default:
        return null;
    }
  }

  /** Clears ink. When `announce` is true, tells every client (used on slide changes). */
  private clearInk(announce = true): void {
    if (!this.ink.length) return;
    this.ink = [];
    this.saveInk(true);
    if (announce) this.broadcast({ t: "ink", op: "clear" });
  }

  /** Persists ink so late joiners and restarts see it. Point streams are batched. */
  private saveInk(now: boolean): void {
    if (this.inkSave) clearTimeout(this.inkSave);
    this.inkSave = null;
    const write = () => void this.ctx.storage.put("ink", this.ink);
    if (now) write();
    else this.inkSave = setTimeout(write, 500);
  }

  private viewerCount(exclude?: WebSocket): number {
    return this.ctx
      .getWebSockets("viewer")
      .filter((w) => w !== exclude && w.readyState === WebSocket.OPEN).length;
  }

  private broadcastViewers(exclude?: WebSocket): void {
    const msg: ServerMessage = { t: "viewers", count: this.viewerCount(exclude) };
    for (const ws of this.ctx.getWebSockets("presenter")) if (ws !== exclude) this.send(ws, msg);
  }

  private broadcast(msg: ServerMessage, except?: WebSocket): void {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      try {
        ws.send(data);
      } catch {
        // socket closing
      }
    }
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // socket closing
    }
  }
}

function clampInt(v: unknown, min: number, max: number): number {
  const n = Math.trunc(Number(v));
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function clamp01(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

function cleanPts(v: unknown): InkPoint[] {
  if (!Array.isArray(v)) return [];
  const out: InkPoint[] = [];
  for (const p of v.slice(0, INK_LIMITS.pointsPerMessage)) {
    if (!Array.isArray(p)) continue;
    out.push([round4(clamp01(p[0])), round4(clamp01(p[1]))]);
  }
  return out;
}

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;
