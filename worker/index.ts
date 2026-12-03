import { Hono, type Context } from "hono";
import {
  LIMITS,
  isFileType,
  WS_PROTOCOL,
  type AddItemRequest,
  type AddItemResponse,
  type CompleteItemRequest,
  type CreateSessionRequest,
  type CreateSessionResponse,
  type DeckItem,
  type ItemType,
  type SessionMeta,
  type UpdateItemRequest,
  type UpdateSessionRequest,
} from "../shared/protocol";
import {
  SAMPLE_DECK_TITLE,
  SAMPLE_DECK_TTL_MS,
  sampleDeckItems,
  sampleSlidePath,
} from "../shared/sample-deck";
import { adminToken, generateCode, normalizeCode, verifyAdmin } from "./auth";
import { parseEmbedUrl, parseYouTubeId } from "./youtube";
import { robotsTxt, serveHtml, sitemapXml } from "./seo";
import { ttlMs, type Env } from "./env";
import { canPresign, itemKey, presignPut, serveObject } from "./r2";
import { chargeLookup, lookupBlocked, lookupLimits } from "./lookup-limit";

export { Session } from "./session-do";

type Vars = { code: string };
type C = Context<{ Bindings: Env; Variables: Vars }>;

const app = new Hono<{ Bindings: Env; Variables: Vars }>();

const ITEM_TYPES: ItemType[] = ["pdf", "image", "video", "youtube", "pptx", "html", "embed"];

const err = (
  c: C,
  status: 400 | 403 | 404 | 409 | 410 | 413 | 415 | 429 | 500 | 503,
  error: string,
) => c.json({ error }, status);

const clientIp = (c: C) => c.req.header("CF-Connecting-IP") ?? "local";

async function limited(limiter: RateLimit | undefined, key: string): Promise<boolean> {
  if (!limiter) return false;
  const { success } = await limiter.limit({ key });
  return !success;
}

const stubFor = (env: Env, code: string) => env.SESSION.get(env.SESSION.idFromName(code));

const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);

// ---------- middleware ----------

app.use("/api/sessions/:code/*", async (c, next) => {
  const code = normalizeCode(c.req.param("code") ?? "");
  if (!code) return err(c, 404, "Session not found");
  c.set("code", code);
  await next();
});
app.use("/api/sessions/:code", async (c, next) => {
  const code = normalizeCode(c.req.param("code") ?? "");
  if (!code) return err(c, 404, "Session not found");
  c.set("code", code);
  await next();
});

async function requireAdmin(c: C): Promise<Response | null> {
  const ok = await verifyAdmin(c.env.SERVER_SECRET, c.get("code"), c.req.header("X-Admin-Token"));
  return ok ? null : err(c, 403, "Invalid presenter link");
}

/** Loads the session, or returns the error response. */
async function loadMeta(c: C): Promise<SessionMeta | Response> {
  const result = await stubFor(c.env, c.get("code")).getMeta();
  if (result.status === "missing") return err(c, 404, "Session not found");
  if (result.status === "gone") return err(c, 410, "This presentation has ended and was deleted");
  return result.meta;
}

// ---------- sessions ----------

app.post("/api/sessions", async (c) => {
  if (!c.env.SERVER_SECRET) return err(c, 500, "Server is missing SERVER_SECRET");
  if (await limited(c.env.CREATE_LIMITER, clientIp(c)))
    return err(c, 429, "Too many sessions created, try again soon");
  const body = await c.req.json<CreateSessionRequest>().catch(() => null);
  const sampleDeck = body?.sampleDeck === true;
  const title = sampleDeck
    ? SAMPLE_DECK_TITLE
    : String(body?.title ?? "")
        .trim()
        .slice(0, 120) || "Untitled presentation";
  const now = Date.now();
  const lifetime = ttlMs(c.env);

  for (let attempt = 0; attempt < 6; attempt++) {
    const code = generateCode();
    const meta: SessionMeta = {
      code,
      title,
      createdAt: now,
      expiresAt: now + (sampleDeck ? Math.min(lifetime, SAMPLE_DECK_TTL_MS) : lifetime),
      deleteOnEnd: sampleDeck || Boolean(body?.deleteOnEnd),
      ended: false,
      items: sampleDeck ? sampleDeckItems() : [],
      ...(sampleDeck ? { sampleDeck: true } : {}),
    };
    if (await stubFor(c.env, code).init(meta)) {
      const token = await adminToken(c.env.SERVER_SECRET, code);
      const res: CreateSessionResponse = {
        code,
        token,
        viewerPath: `/v/${code}`,
        presenterPath: `/p/${code}/${token}`,
      };
      return c.json(res, 201);
    }
  }
  return err(c, 503, "Could not allocate a session code, please retry");
});

app.get("/api/sessions/:code", async (c) => {
  const limits = lookupLimits(c.env, new URL(c.req.url).origin);
  if (await lookupBlocked(limits, clientIp(c))) return err(c, 429, "Too many requests");
  const meta = await loadMeta(c);
  if (!(await chargeLookup(limits, clientIp(c), c.get("code"), !(meta instanceof Response))))
    return err(c, 429, "Too many requests");
  return meta instanceof Response ? meta : c.json(meta);
});

app.get("/api/sessions/:code/admin", async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const meta = await loadMeta(c);
  return meta instanceof Response ? meta : c.json(meta);
});

app.patch("/api/sessions/:code", async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const meta = await loadMeta(c);
  if (meta instanceof Response) return meta;
  const body = (await c.req.json<UpdateSessionRequest>().catch(() => null)) ?? {};
  const result = await stubFor(c.env, c.get("code")).updateSession(body);
  return "error" in result ? err(c, 400, result.error) : c.json(result);
});

app.post("/api/sessions/:code/end", async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const meta = await loadMeta(c);
  if (meta instanceof Response) return meta;
  return c.json(await stubFor(c.env, c.get("code")).end());
});

app.post("/api/sessions/:code/reopen", async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const meta = await loadMeta(c);
  if (meta instanceof Response) return meta;
  return c.json(await stubFor(c.env, c.get("code")).reopen());
});

app.delete("/api/sessions/:code", async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const meta = await loadMeta(c);
  if (meta instanceof Response) return meta;
  await stubFor(c.env, c.get("code")).destroy();
  return c.json({ deleted: true });
});

// ---------- items ----------

app.post("/api/sessions/:code/items", async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const meta = await loadMeta(c);
  if (meta instanceof Response) return meta;

  const body = await c.req.json<AddItemRequest>().catch(() => null);
  if (!body || !ITEM_TYPES.includes(body.type)) return err(c, 400, "Unknown item type");
  const name =
    String(body.name ?? "")
      .trim()
      .slice(0, 200) || body.type;
  const code = c.get("code");
  const stub = stubFor(c.env, code);

  if (body.type === "embed") {
    const url = parseEmbedUrl(String(body.url ?? ""));
    if (!url) return err(c, 400, "Enter a full https:// link to embed");
    // Never frame this app itself: a same-origin frame would share its storage.
    if (new URL(url).origin === new URL(c.req.url).origin)
      return err(c, 400, "You can't embed Present Me inside itself");
    const item: DeckItem = {
      id: newId(),
      type: "embed",
      name:
        String(body.name ?? "")
          .trim()
          .slice(0, 200) || new URL(url).hostname,
      status: "ready",
      pages: 1,
      url,
    };
    const added = await stub.addItem(item);
    if (!added.ok) return err(c, 409, added.error);
    return c.json({ item } satisfies AddItemResponse, 201);
  }

  if (body.type === "youtube") {
    const youtubeId = parseYouTubeId(String(body.url ?? ""));
    if (!youtubeId) return err(c, 400, "Not a valid YouTube link");
    const item: DeckItem = {
      id: newId(),
      type: "youtube",
      name,
      status: "ready",
      pages: 1,
      youtubeId,
    };
    const added = await stub.addItem(item);
    if (!added.ok) return err(c, 409, added.error);
    return c.json({ item } satisfies AddItemResponse, 201);
  }

  const limit = LIMITS[body.type];
  const contentType = String(body.contentType ?? "");
  const size = Number(body.size);
  if (!limit.mime.test(contentType))
    return err(c, 415, `Unsupported file type for ${body.type}: ${contentType || "unknown"}`);
  if (!Number.isFinite(size) || size <= 0) return err(c, 400, "File size is required");
  if (size > limit.maxBytes)
    return err(c, 413, `File too large (max ${Math.round(limit.maxBytes / 1048576)} MB)`);

  const item: DeckItem = {
    id: newId(),
    type: body.type,
    name,
    status: "uploading",
    pages: 0,
    size,
    contentType,
  };
  const added = await stub.addItem(item);
  if (!added.ok) return err(c, 409, added.error);

  const key = itemKey(code, item.id);
  const url = canPresign(c.env)
    ? await presignPut(c.env, key, contentType)
    : new URL(`/api/sessions/${code}/items/${item.id}/upload`, c.req.url).toString();
  const headers: Record<string, string> = { "Content-Type": contentType };
  if (!canPresign(c.env)) headers["X-Admin-Token"] = c.req.header("X-Admin-Token")!;
  return c.json({ item, upload: { url, method: "PUT", headers } } satisfies AddItemResponse, 201);
});

/** Upload through the Worker (used when R2 presigning isn't configured). Limited by the Worker body-size limit. */
app.put("/api/sessions/:code/items/:id/upload", async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const meta = await loadMeta(c);
  if (meta instanceof Response) return meta;
  const code = c.get("code");
  const item = await stubFor(c.env, code).getItem(c.req.param("id"));
  if (!item || !isFileType(item.type)) return err(c, 404, "Item not found");
  if (item.status !== "uploading") return err(c, 409, "Item already uploaded");
  const length = Number(c.req.header("Content-Length"));
  if (!c.req.raw.body || !Number.isFinite(length) || length <= 0)
    return err(c, 400, "Empty upload");
  if (length > LIMITS[item.type].maxBytes) return err(c, 413, "File too large");
  await c.env.BUCKET.put(itemKey(code, item.id), c.req.raw.body, {
    httpMetadata: { contentType: item.contentType },
  });
  return c.json({ ok: true });
});

app.post("/api/sessions/:code/items/:id/complete", async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const meta = await loadMeta(c);
  if (meta instanceof Response) return meta;
  const code = c.get("code");
  const stub = stubFor(c.env, code);
  const item = await stub.getItem(c.req.param("id"));
  if (!item || !isFileType(item.type)) return err(c, 404, "Item not found");
  if (item.status !== "uploading") return c.json(item);

  const head = await c.env.BUCKET.head(itemKey(code, item.id));
  if (!head) return err(c, 400, "Upload not found, please upload the file first");
  const limit = LIMITS[item.type];
  if (head.size > limit.maxBytes) {
    await c.env.BUCKET.delete(itemKey(code, item.id));
    return c.json(await stub.updateItem(item.id, { status: "error", error: "File too large" }));
  }

  const body = (await c.req.json<CompleteItemRequest>().catch(() => null)) ?? {};
  // PDF and PPTX page counts are computed in the presenter's browser.
  const pages =
    item.type === "pdf" || item.type === "pptx"
      ? Math.min(2000, Math.max(0, Math.trunc(Number(body.pages) || 0)))
      : 1;
  return c.json(await stub.updateItem(item.id, { status: "ready", pages, size: head.size }));
});

app.patch("/api/sessions/:code/items/:id", async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const meta = await loadMeta(c);
  if (meta instanceof Response) return meta;
  const body = (await c.req.json<UpdateItemRequest>().catch(() => null)) ?? {};
  const patch: Partial<DeckItem> = {};
  if (typeof body.name === "string") patch.name = body.name.trim().slice(0, 200);
  if (body.pages !== undefined) {
    const pages = Math.trunc(Number(body.pages));
    if (!Number.isFinite(pages) || pages < 0 || pages > 2000)
      return err(c, 400, "Invalid page count");
    patch.pages = pages;
  }
  const stub = stubFor(c.env, c.get("code"));
  const existing = await stub.getItem(c.req.param("id"));
  if (!existing) return err(c, 404, "Item not found");
  if (patch.pages !== undefined && existing.type !== "pdf" && existing.type !== "pptx")
    delete patch.pages;
  return c.json(await stub.updateItem(existing.id, patch));
});

app.delete("/api/sessions/:code/items/:id", async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const current = await loadMeta(c);
  if (current instanceof Response) return current;
  const meta = await stubFor(c.env, c.get("code")).removeItem(c.req.param("id"));
  return meta ? c.json(meta) : err(c, 404, "Item not found");
});

// ---------- files ----------

app.get("/api/sessions/:code/files/:id", async (c) => {
  // Not rate limited (video seeking makes many range requests), so answer a missing session
  // exactly like a missing file: otherwise this route would bypass the code-lookup limiter.
  const meta = await loadMeta(c);
  if (meta instanceof Response) return err(c, 404, "File not found");
  const item = meta.items.find((i) => i.id === c.req.param("id"));
  if (!item || !isFileType(item.type)) return err(c, 404, "File not found");
  const samplePath = meta.sampleDeck ? sampleSlidePath(item.id) : undefined;
  if (samplePath) return c.redirect(samplePath, 302);
  const code = c.get("code");
  return serveObject(c.env.BUCKET, itemKey(code, item.id), c.req.raw);
});

// ---------- websocket ----------

app.get("/ws/:code", async (c) => {
  if (c.req.header("Upgrade")?.toLowerCase() !== "websocket")
    return c.text("Expected WebSocket", 426);
  const code = normalizeCode(c.req.param("code"));
  if (!code) return c.text("Session not found", 404);
  const limits = lookupLimits(c.env, new URL(c.req.url).origin);
  if (await lookupBlocked(limits, clientIp(c))) return c.text("Too many requests", 429);

  const protocols = (c.req.header("Sec-WebSocket-Protocol") ?? "").split(",").map((p) => p.trim());
  if (!protocols.includes(WS_PROTOCOL)) return c.text("Unsupported protocol", 400);
  const token = protocols.find((p) => p && p !== WS_PROTOCOL);
  const isPresenter = await verifyAdmin(c.env.SERVER_SECRET, code, token);

  const stub = stubFor(c.env, code);
  const found = (await stub.getMeta()).status === "ok";
  if (!(await chargeLookup(limits, clientIp(c), code, found)))
    return c.text("Too many requests", 429);

  const headers = new Headers(c.req.raw.headers);
  headers.set("X-Role", isPresenter ? "presenter" : "viewer");
  return stub.fetch(new Request(c.req.url, { headers }));
});

app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));

// ---------- pages ----------

app.get("/robots.txt", (c) => robotsTxt(new URL(c.req.url).origin));
app.get("/sitemap.xml", (c) => sitemapXml(new URL(c.req.url).origin));
// Everything else that reaches the Worker is a page: serve the SPA with per-request meta.
app.get("*", (c) => serveHtml(c.req.raw, c.env));

export default app;
