import { Link } from "./Link";

/** The broadcast-slide mark on the signal gradient tile. */
export function BrandMark({ className = "size-9" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-[30%] bg-gradient-to-br from-brand-500 via-[#5b8cff] to-signal-400 text-white shadow-[0_10px_28px_-12px_rgb(124_108_255/0.9)] ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-[62%]"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="2.5" y="6" width="14" height="10" rx="2" />
        <path d="M7 20h5" />
        <path d="M19.2 8.6a3.6 3.6 0 0 1 0 4.8M21.6 6.4a7 7 0 0 1 0 9.2" />
        <circle cx="9.5" cy="11" r="1.6" fill="currentColor" stroke="none" />
      </svg>
    </span>
  );
}

/** Mark + wordmark, linking home. */
export function BrandLink({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/"
      className={`group inline-flex items-center gap-2.5 whitespace-nowrap font-display text-lg font-bold tracking-tight text-fg ${className}`}
    >
      <BrandMark className="size-9 transition-transform duration-200 ease-[var(--ease-out-strong)] group-hover:-rotate-6" />
      <span>
        Present{" "}
        <span className="bg-gradient-to-r from-brand-400 to-signal-400 bg-clip-text text-transparent">
          Me
        </span>
      </span>
    </Link>
  );
}
