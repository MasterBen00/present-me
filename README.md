# Present Me

Live presentations on Cloudflare with no accounts. Upload a deck and you get a private **presenter link** to control it. Viewers open a **view-only link** (a 6-character code) and follow your slides in real time.

- Supports PDF, images, video, YouTube links and PPTX. PPTX slides are drawn in each viewer's browser with [pptx-glimpse](https://github.com/hirokisakabe/pptx-glimpse), so nothing is converted on the server and it runs on the **Workers Free plan**.
- Sessions are kept for **30 days**. The presenter can choose to delete everything when the presentation ends.
- Presenter link: `/p/{code}/{token}`, where `token = HMAC-SHA256(SERVER_SECRET, code)`. It is derived from the code, so nothing extra is stored, but viewers can't compute it.

## Stack

| Piece                                                                           | Cloudflare product                   |
| ------------------------------------------------------------------------------- | ------------------------------------ |
| React SPA (Vite + Tailwind)                                                     | Workers static assets                |
| API (`worker/index.ts`, Hono)                                                   | Worker                               |
| Per-session state, WebSocket sync, 30-day expiry alarm (`worker/session-do.ts`) | Durable Object (SQLite, hibernation) |
| Uploaded files `sessions/{code}/…`                                              | R2                                   |
| Brute-force protection on codes                                                 | Rate limiting binding                |

## Local development

```bash
pnpm install
cp .dev.vars.example .dev.vars   # set SERVER_SECRET
pnpm dev                         # http://localhost:5173
```

- Uploads go through the Worker locally, so no R2 keys are needed.
- To test expiry, set `SESSION_TTL_SECONDS=10` in `.dev.vars` and restart.

Tests and checks:

```bash
vp test
vp check
```

## Deploy

1. Create the bucket and set the secret:
   ```bash
   wrangler r2 bucket create present-me-decks
   wrangler secret put SERVER_SECRET   # long random string; rotating it invalidates all presenter links
   ```
2. **Large uploads (video):** a Worker request body is capped at 100 MB on most plans. To upload straight to R2 instead:
   - Create an R2 API token (Object Read & Write on the bucket).
   - Set `R2_ACCOUNT_ID` in `wrangler.jsonc`.
   - Run `wrangler secret put R2_ACCESS_KEY_ID` and `wrangler secret put R2_SECRET_ACCESS_KEY`.
   - Add a CORS rule on the bucket allowing `PUT` from your domain with the `Content-Type` header.
3. Add an R2 lifecycle rule as a backstop: delete objects with prefix `sessions/` after 31 days. Sessions purge themselves at 30 days via a Durable Object alarm.
4. Deploy:
   ```bash
   pnpm run deploy
   ```

## SEO, icons and sharing

- **Domain-agnostic meta:** `index.html` holds `__ORIGIN__` placeholders. Page requests run through the Worker ([worker/seo.ts](worker/seo.ts)), which fills in the serving domain for the canonical, Open Graph and Twitter URLs and the JSON-LD. The same build is correct on workers.dev or any custom domain, with no configuration.
- **Per-page tags:**
  - Viewer links (`/v/CODE`) get the presentation's title in their title and social preview, and are sent with `X-Robots-Tag: noindex`.
  - Presenter links (`/p/…`) are `noindex` and never reveal session details.
  - `robots.txt` and `sitemap.xml` are generated per domain.
- **Static files skip the Worker:** bundles, icons and images are listed as exclusions in `run_worker_first` in `wrangler.jsonc`.
- **Icons and the social card:** the sources live in `brand/` (`mark.svg`, `maskable.svg`, `og.svg`). After editing them, regenerate the PNGs in `public/`:
  ```bash
  node scripts/generate-icons.mjs
  ```
  It uses macOS's Arial by default; pass other `.ttf` paths as arguments on other systems.

## PPTX notes

- Only `.pptx` is supported. Old binary `.ppt` files must be re-saved as `.pptx` or exported as PDF.
- The presenter's browser counts the slides when uploading. Each viewer renders the current slide to SVG (shown through `<img>`, so nothing in the deck can run scripts) and pre-renders the next one.
- Rendering is approximate. Animations and transitions aren't supported, and fonts the viewer doesn't have are substituted. For exact layout, upload a PDF export instead.
- pptx-glimpse (~790 KB) is loaded only when a deck contains a PPTX.

## How it works

- `POST /api/sessions` picks a free code. A purged code is never reused, because the old presenter link would otherwise control the new session.
- The presenter's browser connects to `/ws/{code}` with subprotocols `[present.v1, token]`, so the token never appears in a URL. Viewers connect with `[present.v1]`. The Durable Object ignores navigation messages from non-presenter sockets.
- The live state is `{itemIndex, page, media, pointer}`:
  - It is persisted, so late joiners and reconnects land on the current slide.
  - Video and YouTube positions are synced from `media.time` plus the time elapsed, with server clock offset correction.
- **End** either marks the session ended (it stays available until expiry) or, with delete-on-end, purges R2 and the Durable Object right away.
