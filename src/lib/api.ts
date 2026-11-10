import type {
  AddItemRequest,
  AddItemResponse,
  CompleteItemRequest,
  CreateSessionRequest,
  CreateSessionResponse,
  DeckItem,
  SessionMeta,
  UpdateItemRequest,
  UpdateSessionRequest,
} from "../../shared/protocol";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers["X-Admin-Token"] = token;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* no body */
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error ?? `Request failed (${res.status})`;
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

const s = (code: string) => `/api/sessions/${encodeURIComponent(code)}`;

export const api = {
  create: (req: CreateSessionRequest) =>
    call<CreateSessionResponse>("POST", "/api/sessions", undefined, req),
  get: (code: string) => call<SessionMeta>("GET", s(code)),
  getAdmin: (code: string, token: string) => call<SessionMeta>("GET", `${s(code)}/admin`, token),
  update: (code: string, token: string, req: UpdateSessionRequest) =>
    call<SessionMeta>("PATCH", s(code), token, req),
  addItem: (code: string, token: string, req: AddItemRequest) =>
    call<AddItemResponse>("POST", `${s(code)}/items`, token, req),
  completeItem: (code: string, token: string, id: string, req: CompleteItemRequest) =>
    call<DeckItem>("POST", `${s(code)}/items/${id}/complete`, token, req),
  updateItem: (code: string, token: string, id: string, req: UpdateItemRequest) =>
    call<DeckItem>("PATCH", `${s(code)}/items/${id}`, token, req),
  deleteItem: (code: string, token: string, id: string) =>
    call<SessionMeta>("DELETE", `${s(code)}/items/${id}`, token),
  end: (code: string, token: string) =>
    call<{ deleted: boolean }>("POST", `${s(code)}/end`, token, {}),
  reopen: (code: string, token: string) =>
    call<SessionMeta>("POST", `${s(code)}/reopen`, token, {}),
  remove: (code: string, token: string) => call<{ deleted: true }>("DELETE", s(code), token),
};

export function fileUrl(code: string, item: DeckItem): string {
  return `${s(code)}/files/${item.id}`;
}

export function uploadFile(
  upload: { url: string; method: "PUT"; headers: Record<string, string> },
  file: File,
  onProgress: (fraction: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(upload.method, upload.url);
    for (const [k, v] of Object.entries(upload.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`Upload failed (${xhr.status})`));
    xhr.onerror = () => reject(new Error("Upload failed (network error)"));
    xhr.send(file);
  });
}
