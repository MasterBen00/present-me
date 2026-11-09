import { SITE } from "../lib/site";
import { Link } from "./Link";
import { ThemeToggle } from "./ThemeToggle";

/** Computed once at load; fine for a copyright line. */
const YEAR = new Date().getFullYear();

const link = "text-muted transition-colors duration-150 hover:text-fg";

export function SiteFooter({ className = "" }: { className?: string }) {
  return (
    <footer className={`text-xs text-subtle ${className}`}>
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
      <div className="mt-4 flex justify-center">
        <ThemeToggle variant="segmented" />
      </div>
      <p className="mt-3 text-center">
        © {YEAR} {SITE.name} · Made by{" "}
        <a href={SITE.ownerUrl} target="_blank" rel="noopener" className={link}>
          {SITE.owner}
        </a>
      </p>
    </footer>
  );
}
