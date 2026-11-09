import { useEffect, useState } from "react";
import type { SessionMeta } from "../../shared/protocol";
import { getToken } from "./storage";

/** A presentation this browser opened recently. Stored in localStorage only. */
export interface RecentItem {
  code: string;
  title: string;
  role: "presenter" | "viewer";
  /** Epoch ms of the last open. */
  openedAt: number;
  /** Epoch ms when the server deletes it. */
  expiresAt: number;
  ended?: boolean;
}

const KEY = "pm:recent";
const MAX = 20;
const listeners = new Set<(items: RecentItem[]) => void>();

function isItem(v: unknown): v is RecentItem {
  const o = v as RecentItem;
  return (
    !!o &&
    typeof o.code === "string" &&
    typeof o.title === "string" &&
    (o.role === "presenter" || o.role === "viewer") &&
    typeof o.openedAt === "number" &&
    typeof o.expiresAt === "number"
  );
}

/** Reads the list, dropping anything expired or malformed. */
export function loadRecent(): RecentItem[] {
  let raw: unknown;
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const now = Date.now();
  return raw
    .filter(isItem)
    .filter((i) => i.expiresAt > now)
    .sort((a, b) => b.openedAt - a.openedAt);
}

function save(items: RecentItem[]) {
  const list = items.sort((a, b) => b.openedAt - a.openedAt).slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked: the list just won't persist */
  }
  for (const l of listeners) l(list);
}

/** Records an open. A presenter entry is never downgraded to viewer for the same code. */
export function recordRecent(meta: SessionMeta, role: RecentItem["role"]) {
  const items = loadRecent();
  const prev = items.find((i) => i.code === meta.code);
  const keepPresenter = prev?.role === "presenter" && getToken(meta.code) !== null;
  const item: RecentItem = {
    code: meta.code,
    title: meta.title,
    role: keepPresenter ? "presenter" : role,
    openedAt: Date.now(),
    expiresAt: meta.expiresAt,
    ended: meta.ended,
  };
  save([item, ...items.filter((i) => i.code !== meta.code)]);
}

/** Updates stored details (e.g. a new title) without changing the order. */
export function refreshRecent(meta: SessionMeta) {
  const items = loadRecent();
  const i = items.findIndex((x) => x.code === meta.code);
  if (i < 0) return;
  items[i] = { ...items[i], title: meta.title, expiresAt: meta.expiresAt, ended: meta.ended };
  save(items);
}

export function forgetRecent(code: string) {
  save(loadRecent().filter((i) => i.code !== code));
}

export function clearRecent() {
  save([]);
}

/** Live view of the list; updates when any page records or removes an item. */
export function useRecent(): RecentItem[] {
  const [items, setItems] = useState(loadRecent);
  useEffect(() => {
    listeners.add(setItems);
    // Other tabs.
    const onStorage = (e: StorageEvent) => e.key === KEY && setItems(loadRecent());
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(setItems);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return items;
}
