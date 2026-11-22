import { SITE } from "../lib/site";
import { BrandMark } from "./Brand";
import { Link } from "./Link";
import { ThemeToggle } from "./ThemeToggle";

/** Computed once at load; fine for a copyright line. */
const YEAR = new Date().getFullYear();

const link = "text-muted transition-colors duration-150 hover:text-fg";

export function SiteFooter({ className = "" }: { className?: string }) {
  return (
    <footer className={`text-sm ${className}`}>
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-5 px-4 py-8 sm:flex-row sm:px-6">
        <div className="flex items-center gap-3">
          <BrandMark className="size-8" />
          <p className="text-xs text-subtle">
            © {YEAR} {SITE.name}
            <br />
            Made by{" "}
            <a
              href={SITE.ownerUrl}
              target="_blank"
              rel="noopener"
              className={`${link} font-medium`}
            >
              {SITE.owner}
            </a>
          </p>
        </div>
        <span className="hidden flex-1 sm:block" />
        <nav
          aria-label="Site"
          className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1"
        >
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
        <ThemeToggle variant="segmented" />
      </div>
    </footer>
  );
}
