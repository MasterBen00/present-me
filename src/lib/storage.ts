const key = (code: string) => `pm:token:${code}`;

export function getToken(code: string): string | null {
  try {
    return localStorage.getItem(key(code));
  } catch {
    return null;
  }
}

export function setToken(code: string, token: string) {
  try {
    localStorage.setItem(key(code), token);
  } catch {
    /* ignore */
  }
}

export function clearToken(code: string) {
  try {
    localStorage.removeItem(key(code));
  } catch {
    /* ignore */
  }
}

/** Random id that marks this browser as one viewer, so a poll vote and upvotes count once. */
let viewerId: string | null = null;
export function getViewerId(): string {
  return (viewerId ??= loadViewerId());
}
function loadViewerId(): string {
  const k = "pm:viewer";
  try {
    const saved = localStorage.getItem(k);
    if (saved && /^[A-Za-z0-9_-]{8,40}$/.test(saved)) return saved;
    const id = crypto.randomUUID().replace(/-/g, "");
    localStorage.setItem(k, id);
    return id;
  } catch {
    return crypto.randomUUID().replace(/-/g, "");
  }
}
