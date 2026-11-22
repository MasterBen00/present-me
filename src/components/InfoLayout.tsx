import { motion } from "motion/react";
import type { ReactNode } from "react";
import { enter } from "../lib/motion";
import { useDocumentTitle } from "../lib/title";
import { Backdrop } from "./Backdrop";
import { BrandLink } from "./Brand";
import { Link } from "./Link";
import { SiteFooter } from "./SiteFooter";
import { ThemeToggle } from "./ThemeToggle";

/** Layout for content pages (About, Privacy, Terms). */
export function InfoLayout({
  title,
  intro,
  updated,
  children,
}: {
  title: string;
  intro?: ReactNode;
  updated?: string;
  children: ReactNode;
}) {
  useDocumentTitle(title);
  return (
    <div className="relative flex min-h-full flex-col bg-page text-fg-2">
      <Backdrop />
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center gap-2 px-4 py-4 sm:px-6">
        <BrandLink />
        <span className="flex-1" />
        <ThemeToggle className="!rounded-full" />
        <Link
          href="/"
          className="inline-flex h-10 items-center rounded-full bg-gradient-to-r from-brand-500 via-[#5b8cff] to-signal-500 px-4 text-sm font-semibold text-white shadow-[0_10px_24px_-12px_rgb(124_108_255/0.9)] hover:brightness-110"
        >
          <span className="sm:hidden">Start</span>
          <span className="hidden sm:inline">Start presenting</span>
        </Link>
      </header>

      {/* Rare page view: one calm entrance, no stagger. */}
      <motion.main
        variants={enter}
        initial="hidden"
        animate="show"
        className="relative z-10 mx-auto w-full max-w-3xl flex-1 px-4 pt-10 pb-20 sm:px-6"
      >
        <p className="font-mono text-xs tracking-widest text-accent uppercase">Present Me</p>
        <h1 className="mt-3 text-4xl font-extrabold tracking-[-0.03em] text-fg sm:text-5xl">
          {title}
        </h1>
        {updated && <p className="mt-3 text-sm text-subtle">Last updated {updated}</p>}
        {intro && <div className="mt-5 text-lg leading-relaxed text-muted">{intro}</div>}
        <article className="mt-10 space-y-4 rounded-[2rem] bg-surface-1 p-6 leading-relaxed shadow-[0_0_0_1px_var(--line)] sm:p-10 [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-2 [&_h2]:mt-10 [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:text-fg [&_h2:first-child]:mt-0 [&_h3]:mt-6 [&_h3]:font-semibold [&_h3]:text-fg [&_li]:pl-1 [&_strong]:text-fg [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_ul]:marker:text-accent">
          {children}
        </article>
      </motion.main>

      <SiteFooter className="relative z-10 border-t border-line" />
    </div>
  );
}
