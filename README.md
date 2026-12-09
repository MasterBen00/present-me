# Present Me

Live presentations with no accounts, running entirely on Cloudflare (Workers Free plan friendly).

Upload a deck and you get a private **presenter link** to control it. Your audience opens a **viewer link** or types a 6-character code, then follows every slide, laser pointer and pen stroke on their own screen in real time.

![Present Me social card](public/og.png)

## Features

- **Sample deck:** start a live demo with three slides, a shared annotation, a draft poll, and a viewer link. Sample rooms expire within an hour.
- **Any content:** PDF, PowerPoint (`.pptx`), images, video and YouTube links, mixed in one deck.
- **Interactive slides:** upload an `.html` file or paste HTML code (quizzes, demos, simulations), or embed a website. The presenter and every viewer get their own live, clickable copy.
  - Uploaded and pasted HTML runs in a sandboxed iframe (`srcdoc`, no `allow-same-origin`), so it can't read the app's storage, including presenter keys.
  - Embedded sites show an "Open" fallback, because many sites refuse to be framed.
- **Live sync:** viewers follow slide changes, video play/pause/seek, the laser pointer and drawings. Late joiners land on the current slide with its drawings.
- **Live polls:** prepare a poll (question + 2–6 options) in the editor or create one on the fly from the presenter screen, then launch it. Viewers vote once from a card on their screen (a bottom sheet on phones). The presenter watches animated live results with counts, percentages and a total, closes voting, and chooses whether viewers see the results.
- **Audience Q&A:** viewers ask questions (optional name, up to 280 characters) and upvote each other's, once per question. The presenter's Q&A panel sorts by votes, then time, and can mark questions answered, hide them, or highlight one on every viewer's screen. Q&A can be turned off; viewers then see that it's off.
- **Marker tools:** a pen and a highlighter in 5 colors, plus undo and clear. Drawing works with mouse, touch and stylus. Ink belongs to the current slide and clears when the slide changes.
- **Presenter screen:**
  - A 16:9 stage with a control dock and an "Up next" preview.
  - A slide list, the audience code with a QR code, a viewer count and a timer.
  - On a phone it works like a remote, with big Prev/Next buttons.
- **Viewer screen:**
  - A framed slide on desktop, and a black full-screen mode whose controls hide when idle.
  - On a phone: a portrait layout with a progress card, and an edge-to-edge slide when held sideways.
- **No accounts:** the presenter link is the key. Sessions are kept for **30 days**, or deleted the moment the presentation ends if the presenter chooses.
- **Works on any domain:** SEO and social-preview tags are filled in per request. Viewer links preview with the presentation's title.
- **Accessible motion:** purposeful, fast animations that respect `prefers-reduced-motion`. Slide changes are instant.

### Keyboard shortcuts (presenter)

| Key                    | Action                       |
| ---------------------- | ---------------------------- |
| `→` `↓` `Space` `PgDn` | Next slide                   |
| `←` `↑` `PgUp`         | Previous slide               |
| `Home` / `End`         | First / last slide           |
| `P`                    | Laser pointer                |
| `D` / `H`              | Pen / highlighter            |
| `1`–`5`                | Ink color                    |
| `Z` or `Cmd/Ctrl+Z`    | Undo stroke                  |
| `C`                    | Clear drawings on this slide |
| `Esc`                  | Put the tool down            |
| `F`                    | Full screen (viewers too)    |
| `V`                    | Polls panel                  |
| `Q`                    | Q&A panel                    |

## Stack

| Piece                                                                                      | Cloudflare product                   |
| ------------------------------------------------------------------------------------------ | ------------------------------------ |
| React 19 SPA (Vite+, Tailwind v4, Motion)                                                  | Workers static assets                |
| API, uploads, SEO HTML rewriting (`worker/index.ts`, Hono)                                 | Worker                               |
| Per-session state, WebSocket sync, ink, polls, Q&A, 30-day expiry (`worker/session-do.ts`) | Durable Object (SQLite, hibernation) |
| Uploaded files `sessions/{code}/…`                                                         | R2                                   |
| Brute-force protection on codes                                                            | Rate limiting binding                |

PDFs render with PDF.js and PPTX with [pptx-glimpse](https://github.com/hirokisakabe/pptx-glimpse), both in the browser. Nothing is converted on the server.

### Project layout

```
shared/protocol.ts     Types shared by Worker and UI: deck, live state, ink, polls, Q&A, WebSocket messages, limits
worker/
  index.ts             REST API, uploads, file serving (Range), WebSocket upgrade, page routes
  session-do.ts        Session Durable Object: manifest, live state, ink, polls, Q&A, broadcast, expiry alarm, purge
  audience.ts          Poll/question input cleanup, question rate limit, viewer-safe poll view
  auth.ts              6-char codes and HMAC presenter tokens
  lookup-limit.ts      Code lookup limits: misses strict per IP, live codes loose per IP + code
  r2.ts                Presigned uploads, Range streaming, prefix purge
  seo.ts               robots.txt, sitemap.xml, per-request meta rewriting
src/
  pages/               CreatePage (home), PresenterPage, ViewerPage
  components/          Editor (upload page), PresentView, SlideRenderer, InkLayer, ConfirmDialog,
                       AudiencePanel (presenter polls/Q&A), ViewerAudience (viewer poll, Q&A, highlight), …
  lib/                 API client, WebSocket hook, PDF/PPTX loaders, ink helpers, motion tokens
brand/                 Source SVGs for icons and the social card
scripts/               generate-icons.mjs (rasterizes brand/ into public/)
```

## Local development

```bash
pnpm install
cp .dev.vars.example .dev.vars   # set SERVER_SECRET to a long random string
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
   wrangler secret put SERVER_SECRET   # rotating it invalidates every presenter link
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

No domain setting is needed; see below.

## How it works

### Sessions and links

- `POST /api/sessions` picks a free 6-character code (Crockford base32, no look-alike letters).
- The presenter link is `/p/{code}/{token}`, where `token = HMAC-SHA256(SERVER_SECRET, code)`. It's derived from the code, so nothing extra is stored, but viewers can't compute it without the secret.
- The presenter page moves the token into `localStorage` and removes it from the address bar.
- A purged code is never reused, because the old presenter link would otherwise control the new session.
- **End** either marks the session ended (it stays available until expiry) or, with delete-on-end, purges R2 and the Durable Object right away.

### Live sync

- Everyone connects to `/ws/{code}`. The presenter adds the token as a WebSocket subprotocol (`[present.v1, token]`), so it never appears in a URL. The Durable Object ignores control messages from viewer sockets.
- The live state `{itemIndex, page, media, pointer}` is persisted, so late joiners and reconnects land on the current slide.
- Video and YouTube positions are synced from `media.time` plus the time elapsed, with server clock offset correction.
- **Ink:**
  - Strokes use coordinates normalized to the 16:9 stage, so they line up on every screen.
  - Points stream at about 30 messages a second while drawing.
  - The Durable Object validates every stroke (allowed colors, coordinates clamped to the stage, at most 300 strokes per slide and 3,000 points per stroke).
  - It relays strokes to viewers, stores them for late joiners, and clears them on slide change.

### Polls and Q&A

Everything runs over the same WebSocket and lives in the session's Durable Object, so there's no extra service. Typed messages are in [shared/protocol.ts](shared/protocol.ts).

- **Who can send what:** presenter-only messages (`poll:create`, `poll:edit`, `poll:delete`, `poll:launch`, `poll:close`, `poll:results`, `poll:dismiss`, `qa:toggle`, `qa:mark`, `qa:highlight`) are dropped unless the socket was opened with the presenter token. Any socket may send `poll:vote`, `qa:ask` and `qa:upvote`.
- **One vote per viewer:** each browser keeps a random viewer id in `localStorage` and connects to `/ws/{code}?vid=…`. The Durable Object stores it on the socket and counts one poll vote and one upvote per question per id, so reloading doesn't allow a second vote. It isn't bulletproof (a new browser profile is a new viewer), which is fine for a live room.
- **What viewers receive:** only the poll on screen (`poll`), with counts only when the presenter shows results, and only questions that aren't hidden. Presenters get every poll with live counts (`polls`) and every question. `hello` carries the current polls, Q&A state and, for viewers, their own votes (`mine`). Vote count updates are batched to at most one message every 250 ms.
- **Spam and text:** questions are limited per connection (3 a minute, at least 5 s apart) and to 300 per session; a session holds up to 30 polls. All text is trimmed, stripped of control and bidi-override characters, length-capped on the server, and always rendered as plain text.
- **Storage and retention:** polls, voter lists and questions are saved in the Durable Object's storage (writes batched every 300 ms), so they survive restarts. They follow the session's 30-day expiry and are deleted with it, by delete-on-end, or by **Delete**.
- **Compatibility:** the new `hello` fields are optional and older clients ignore message types they don't know, so a deploy doesn't break open tabs.

### SEO, icons and sharing

- **Domain-agnostic meta:** `index.html` holds `__ORIGIN__` placeholders. Page requests run through the Worker ([worker/seo.ts](worker/seo.ts)), which fills in the serving domain for the canonical, Open Graph and Twitter URLs and the JSON-LD. The same build is correct on workers.dev, a custom domain or localhost.
- **Per-page tags:**
  - Viewer links (`/v/CODE`) preview with the presentation's title and send `X-Robots-Tag: noindex`.
  - Presenter links (`/p/…`) are `noindex` and never reveal session details.
  - `robots.txt` and `sitemap.xml` are generated per domain.
- **Static files skip the Worker:** bundles, icons and images are listed as exclusions in `run_worker_first` in `wrangler.jsonc`.
- **Icons and the social card:** the sources live in `brand/`. After editing them, regenerate the PNGs in `public/`:
  ```bash
  node scripts/generate-icons.mjs
  ```
  It uses macOS's Arial by default; pass other `.ttf` paths as arguments on other systems.

### PPTX notes

- Only `.pptx` is supported. Old binary `.ppt` files must be re-saved as `.pptx` or exported as PDF.
- The presenter's browser counts the slides when uploading. Each viewer renders the current slide to SVG (shown through `<img>`, so nothing in the deck can run scripts) and pre-renders the next one.
- Rendering is approximate. Animations and transitions aren't supported, and fonts the viewer doesn't have are substituted. For exact layout, upload a PDF export instead.
- pptx-glimpse (~790 KB) is loaded only when a deck contains a PPTX.

## Limitations

- **Drawings:** the eraser clears the whole slide (there's no partial erase), and drawings aren't kept when you leave a slide and come back.
- **Video slides:** while the pen or highlighter is active it captures clicks, so put the tool down (`Esc`) to use the player.
- **Polls and Q&A:** one poll is on screen at a time. Votes are once per browser, not per person. Drafts can be edited; a launched poll can't (create a new one instead).
- **Upload size:** without R2 API keys, uploads go through the Worker and are limited to about 100 MB.
- **Rate limiting:** the binding's availability on the Workers Free plan isn't officially documented. If a deploy rejects it, remove the `ratelimits` block from `wrangler.jsonc`; the code treats the limiters as optional.
