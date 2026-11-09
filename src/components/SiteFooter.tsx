import { SITE } from "../lib/site";
import { Link } from "./Link";

/** Computed once at load; fine for a copyright line. */
const YEAR = new Date().getFullYear();

const link = "text-slate-400 transition-colors duration-150 hover:text-white";

export function SiteFooter({ className = "" }: { className?: string }) {
  return (
    <footer className={`text-xs text-slate-500 ${className}`}>
      <nav aria-label="Site" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <Link href="/about" className={link}>
          About
        </Link>
        <Link href="/privacy" className={link}>
          Privacy
        </Link>
        <Link href="/terms" className={link}>
          Terms
        </Link>
      </nav>
      <p className="mt-2 text-center">
        © {YEAR} {SITE.name} · Made by{" "}
        <a href={SITE.ownerUrl} target="_blank" rel="noopener" className={link}>
          {SITE.owner}
        </a>
      </p>
    </footer>
  );
}
