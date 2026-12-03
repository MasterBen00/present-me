// Shared types between the Worker and the React app.

export type ItemType = "pdf" | "image" | "video" | "youtube" | "pptx" | "html" | "embed";

/** Types backed by an uploaded file (the rest are links). */
export type FileItemType = Exclude<ItemType, "youtube" | "embed">;
export const isFileType = (t: ItemType): t is FileItemType => t !== "youtube" && t !== "embed";
export type ItemStatus = "uploading" | "ready" | "error";

export interface DeckItem {
  id: string;
  type: ItemType;
  name: string;
  status: ItemStatus;
  /** Number of pages/slides (pdf, pptx). 1 for every other type. 0 = unknown yet. */
  pages: number;
  size?: number;
  contentType?: string;
  /** YouTube video id (type === "youtube"). */
  youtubeId?: string;
  /** Website shown in a frame (type === "embed"). Always https. */
  url?: string;
  error?: string;
}

/** Shape of the stage every viewer sees: 16:9 (landscape) or 9:16 (portrait). */
export type Orientation = "landscape" | "portrait";
/** Sessions created before the setting existed have no value: they're landscape. */
export const orientationOf = (meta: Pick<SessionMeta, "orientation">): Orientation =>
  meta.orientation === "portrait" ? "portrait" : "landscape";

export interface SessionMeta {
  code: string;
  title: string;
  createdAt: number;
  expiresAt: number;
  deleteOnEnd: boolean;
  ended: boolean;
  sampleDeck?: true;
  orientation?: Orientation;
  items: DeckItem[];
}

export interface MediaState {
  playing: boolean;
  /** Media time in seconds at `updatedAt`. */
  time: number;
  /** Server epoch ms when this media state was set. */
  updatedAt: number;
}

export interface LiveState {
  itemIndex: number;
  page: number; // 1-based
  media: MediaState;
  /** Normalized 0..1 pointer position, or null when hidden. */
  pointer: { x: number; y: number } | null;
}

// ---- Ink (marker annotations) ----
// Coordinates are normalized 0..1 within the stage. Ink belongs to the current slide and is
// cleared when the slide changes.

export const INK_TOOLS = ["pen", "highlighter", "line", "arrow", "rect", "ellipse"] as const;
export type InkTool = (typeof INK_TOOLS)[number];
/** Shapes are dragged from one corner to the other: only a stroke's first and last points count. */
export const INK_SHAPES = ["line", "arrow", "rect", "ellipse"] as const;
export type InkShape = (typeof INK_SHAPES)[number];
export const isInkShape = (t: string): t is InkShape =>
  (INK_SHAPES as readonly string[]).includes(t);
export type InkPoint = [x: number, y: number];

export interface InkStroke {
  id: string;
  tool: InkTool;
  /** CSS hex color. */
  color: string;
  pts: InkPoint[];
}

export type InkOp =
  | { op: "add"; stroke: InkStroke }
  | { op: "pts"; id: string; pts: InkPoint[] }
  | { op: "undo" }
  | { op: "clear" };

export const INK_COLORS = ["#ef4444", "#facc15", "#22c55e", "#3b82f6", "#ffffff"] as const;
export const INK_LIMITS = { strokes: 300, pointsPerStroke: 3000, pointsPerMessage: 64 };

// ---- Polls ----

export const POLL_LIMITS = {
  question: 200,
  option: 80,
  minOptions: 2,
  maxOptions: 6,
  /** Polls one session can hold. */
  polls: 30,
} as const;

/** draft: prepared, not shown. live: viewers can vote. closed: voting over, results kept. */
export type PollStatus = "draft" | "live" | "closed";

/** A poll as the presenter sees it, with live counts. */
export interface Poll {
  id: string;
  question: string;
  options: string[];
  /** Vote count per option, same order as `options`. */
  votes: number[];
  status: PollStatus;
  /** Whether viewers see the results. */
  showResults: boolean;
  createdAt: number;
}

/** The poll on screen for viewers. Counts are only included when the presenter shows results. */
export interface PublicPoll {
  id: string;
  question: string;
  options: string[];
  status: "live" | "closed";
  results: number[] | null;
}

export interface PollInput {
  question: string;
  options: string[];
}

// ---- Q&A ----

export const QA_LIMITS = {
  text: 280,
  name: 40,
  /** Questions one session can hold. */
  questions: 300,
  /** Per connection: at most `perWindow` questions every `windowMs`, `minGapMs` apart. */
  perWindow: 3,
  windowMs: 60_000,
  minGapMs: 5_000,
} as const;

export interface Question {
  id: string;
  /** Plain text: always render as text, never as HTML. */
  text: string;
  /** Optional display name ("" = anonymous). */
  name: string;
  votes: number;
  createdAt: number;
  answered: boolean;
  /** Hidden questions are only sent to presenters. */
  hidden: boolean;
}

export interface QaState {
  enabled: boolean;
  /** Question shown on every viewer's screen. */
  highlightId: string | null;
  /** Viewers get only visible questions. */
  questions: Question[];
}

/** What this viewer (by viewer id) already did, so a reload keeps the vote and upvotes. */
export interface ViewerMine {
  /** Poll id -> chosen option index. */
  votes: Record<string, number>;
  /** Question ids this viewer upvoted. */
  upvoted: string[];
}

/** Presenter-only messages (dropped from viewer connections). */
export type PresenterMessage =
  | { t: "goto"; itemIndex: number; page: number }
  | { t: "media"; playing: boolean; time: number }
  | { t: "pointer"; x: number; y: number }
  | { t: "pointer"; hide: true }
  | ({ t: "ink" } & InkOp)
  | ({ t: "poll:create"; launch?: boolean } & PollInput)
  | ({ t: "poll:edit"; id: string } & PollInput)
  | { t: "poll:delete"; id: string }
  | { t: "poll:launch"; id: string }
  | { t: "poll:close"; id: string }
  | { t: "poll:results"; id: string; show: boolean }
  /** Takes the current poll off viewers' screens. */
  | { t: "poll:dismiss" }
  | { t: "qa:toggle"; enabled: boolean }
  | { t: "qa:mark"; id: string; answered?: boolean; hidden?: boolean }
  | { t: "qa:highlight"; id: string | null };

/** Messages any connection may send. Votes count once per viewer id. */
export type AudienceMessage =
  | { t: "ping"; at: number }
  | { t: "poll:vote"; id: string; option: number }
  | { t: "qa:ask"; text: string; name?: string }
  | { t: "qa:upvote"; id: string; on: boolean };

/** Messages sent over the WebSocket. Presenter messages from viewer connections are ignored. */
export type ClientMessage = PresenterMessage | AudienceMessage;

/** Messages sent by the server. */
export type ServerMessage =
  | {
      t: "hello";
      role: "presenter" | "viewer";
      meta: SessionMeta;
      state: LiveState;
      ink: InkStroke[];
      viewers: number;
      now: number;
      // Added with polls and Q&A; absent from older servers.
      /** Presenters only. */
      polls?: Poll[];
      /** Presenters only: the poll on viewers' screens. */
      activePollId?: string | null;
      /** Viewers only. */
      poll?: PublicPoll | null;
      qa?: QaState;
      /** Viewers only. */
      mine?: ViewerMine;
    }
  | ({ t: "ink" } & InkOp)
  /** Presenters: every poll, sent on any poll change (vote updates are batched). */
  | { t: "polls"; polls: Poll[]; activePollId: string | null }
  /** Viewers: the poll on screen, or null. */
  | { t: "poll"; poll: PublicPoll | null }
  | { t: "qa:state"; enabled: boolean; highlightId: string | null }
  /** Adds or updates one question. */
  | { t: "question"; question: Question }
  /** Viewers: a question was hidden. */
  | { t: "question:remove"; id: string }
  /** To one viewer, after they vote or upvote. */
  | { t: "mine"; mine: ViewerMine }
  /** To one connection: the result of an action (e.g. question sent, rate limited). */
  | { t: "notice"; ok: boolean; text: string }
  | { t: "state"; state: LiveState; now: number }
  | { t: "meta"; meta: SessionMeta }
  | { t: "viewers"; count: number }
  | { t: "ended"; deleted: boolean }
  | { t: "pong"; at: number; now: number };

/**
 * WebSocket subprotocol used by every client. Presenters add the admin token as a second protocol.
 * Clients may pass `?vid=<viewer id>` (8-40 chars of [A-Za-z0-9_-]) so poll votes and upvotes
 * count once per viewer across reconnects.
 */
export const WS_PROTOCOL = "present.v1";

export const MAX_ITEMS = 50;

export const LIMITS: Record<FileItemType, { maxBytes: number; mime: RegExp }> = {
  pdf: { maxBytes: 50 * 1024 * 1024, mime: /^application\/pdf$/ },
  pptx: {
    maxBytes: 50 * 1024 * 1024,
    // .pptx only; legacy binary .ppt can't be rendered in the browser.
    mime: /^application\/vnd\.openxmlformats-officedocument\.presentationml\.presentation$/,
  },
  image: { maxBytes: 20 * 1024 * 1024, mime: /^image\/(png|jpeg|gif|webp|avif|svg\+xml)$/ },
  video: { maxBytes: 500 * 1024 * 1024, mime: /^video\/(mp4|webm|ogg|quicktime)$/ },
  // Interactive page: a single self-contained HTML file (uploaded or pasted).
  html: { maxBytes: 5 * 1024 * 1024, mime: /^text\/html$/ },
};

// ---- REST API shapes ----

export type CreateSessionRequest =
  | { sampleDeck: true }
  | { sampleDeck?: false; title: string; deleteOnEnd: boolean };
export interface CreateSessionResponse {
  code: string;
  token: string;
  viewerPath: string;
  presenterPath: string;
}

export interface AddItemRequest {
  type: ItemType;
  name: string;
  size?: number;
  contentType?: string;
  /** For youtube and embed items. */
  url?: string;
}
export interface AddItemResponse {
  item: DeckItem;
  /** Where to PUT the file body (absent for youtube and embed). */
  upload?: { url: string; method: "PUT"; headers: Record<string, string> };
}

export interface CompleteItemRequest {
  pages?: number;
}
export interface UpdateItemRequest {
  name?: string;
  pages?: number;
}
export interface UpdateSessionRequest {
  title?: string;
  deleteOnEnd?: boolean;
  orientation?: Orientation;
  /** Full list of item ids in the new order. */
  order?: string[];
}

export interface ApiError {
  error: string;
}

export const VIEWER_ID_RE = /^[A-Za-z0-9_-]{8,40}$/;
