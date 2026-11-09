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
