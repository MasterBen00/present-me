import type { AnchorHTMLAttributes } from "react";
import { navigate } from "../lib/nav";

/** In-app link: a real <a> (works with open-in-new-tab and crawlers) that navigates client-side. */
export function Link({
  href,
  onClick,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        onClick?.(e);
        if (
          e.defaultPrevented ||
          e.button !== 0 ||
          e.metaKey ||
          e.ctrlKey ||
          e.shiftKey ||
          e.altKey
        )
          return;
        e.preventDefault();
        navigate(href);
      }}
      {...rest}
    />
  );
}
