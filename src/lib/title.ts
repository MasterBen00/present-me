import { useEffect } from "react";

const SITE = "Present Me";
export const DEFAULT_TITLE = "Present Me · Live presentations, no sign-up";

/** Keeps the tab title in sync on client-side navigation (the Worker sets it on first load). */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    document.title = title ? `${title} · ${SITE}` : DEFAULT_TITLE;
  }, [title]);
}
