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

/** Messages sent by the presenter over the WebSocket. Viewer messages other than ping are ignored. */
export type ClientMessage =
  | { t: "goto"; itemIndex: number; page: number }
  | { t: "media"; playing: boolean; time: number }
  | { t: "pointer"; x: number; y: number }
  | { t: "pointer"; hide: true }
  | ({ t: "ink" } & InkOp)
  | { t: "ping"; at: number };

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
    }
  | ({ t: "ink" } & InkOp)
  | { t: "state"; state: LiveState; now: number }
  | { t: "meta"; meta: SessionMeta }
  | { t: "viewers"; count: number }
  | { t: "ended"; deleted: boolean }
  | { t: "pong"; at: number; now: number };

/** WebSocket subprotocol used by every client. Presenters add the admin token as a second protocol. */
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

export interface CreateSessionRequest {
  title: string;
  deleteOnEnd: boolean;
}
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
