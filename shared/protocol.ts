// Shared types between the Worker and the React app.

export type ItemType = "pdf" | "image" | "video" | "youtube" | "pptx";
export type ItemStatus = "uploading" | "converting" | "ready" | "error";

export interface DeckItem {
  id: string;
  type: ItemType;
  name: string;
  status: ItemStatus;
  /** Number of pages (pdf / converted pptx). 1 for image, video and youtube. 0 = unknown yet. */
  pages: number;
  size?: number;
  contentType?: string;
  /** YouTube video id (type === "youtube"). */
  youtubeId?: string;
  /** True once a pptx has a converted PDF available. */
  hasPdf?: boolean;
  error?: string;
}

export interface SessionMeta {
  code: string;
  title: string;
  createdAt: number;
  expiresAt: number;
  deleteOnEnd: boolean;
  ended: boolean;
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

/** Messages sent by the presenter over the WebSocket. Viewer messages other than ping are ignored. */
export type ClientMessage =
  | { t: "goto"; itemIndex: number; page: number }
  | { t: "media"; playing: boolean; time: number }
  | { t: "pointer"; x: number; y: number }
  | { t: "pointer"; hide: true }
  | { t: "ping"; at: number };

/** Messages sent by the server. */
export type ServerMessage =
  | {
      t: "hello";
      role: "presenter" | "viewer";
      meta: SessionMeta;
      state: LiveState;
      viewers: number;
      now: number;
    }
  | { t: "state"; state: LiveState; now: number }
  | { t: "meta"; meta: SessionMeta }
  | { t: "viewers"; count: number }
  | { t: "ended"; deleted: boolean }
  | { t: "pong"; at: number; now: number };

/** WebSocket subprotocol used by every client. Presenters add the admin token as a second protocol. */
export const WS_PROTOCOL = "present.v1";

export const MAX_ITEMS = 50;

export const LIMITS: Record<Exclude<ItemType, "youtube">, { maxBytes: number; mime: RegExp }> = {
  pdf: { maxBytes: 50 * 1024 * 1024, mime: /^application\/pdf$/ },
  pptx: {
    maxBytes: 50 * 1024 * 1024,
    mime: /^application\/vnd\.openxmlformats-officedocument\.presentationml\.presentation$|^application\/vnd\.ms-powerpoint$/,
  },
  image: { maxBytes: 20 * 1024 * 1024, mime: /^image\/(png|jpeg|gif|webp|avif|svg\+xml)$/ },
  video: { maxBytes: 500 * 1024 * 1024, mime: /^video\/(mp4|webm|ogg|quicktime)$/ },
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
  /** For youtube items. */
  url?: string;
}
export interface AddItemResponse {
  item: DeckItem;
  /** Where to PUT the file body (absent for youtube). */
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
  /** Full list of item ids in the new order. */
  order?: string[];
}

export interface ApiError {
  error: string;
}
