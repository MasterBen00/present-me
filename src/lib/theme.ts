import { useCallback, useEffect, useState } from "react";

export type ThemePref = "system" | "light" | "dark";
const KEY = "pm:theme";
const THEME_COLOR = { dark: "#070a18", light: "#f5f6fb" } as const;

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

const systemDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

/** Applies a preference to <html>. Mirrors the inline script in index.html. */
export function applyTheme(pref: ThemePref) {
  const theme = pref === "system" ? (systemDark() ? "dark" : "light") : pref;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[theme]);
}

const listeners = new Set<(p: ThemePref) => void>();

/** Theme preference shared across every toggle on the page. */
export function useTheme(): [ThemePref, (p: ThemePref) => void] {
  const [pref, setPrefState] = useState<ThemePref>(readPref);

  useEffect(() => {
    listeners.add(setPrefState);
    return () => void listeners.delete(setPrefState);
  }, []);

  // Follow OS changes while on "system".
  useEffect(() => {
    if (pref !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [pref]);

  const setPref = useCallback((p: ThemePref) => {
    try {
      if (p === "system") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, p);
    } catch {
      /* private mode: still applies for this page view */
    }
    applyTheme(p);
    for (const l of listeners) l(p);
  }, []);

  return [pref, setPref];
}
