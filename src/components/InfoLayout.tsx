import { motion } from "motion/react";
import type { ReactNode } from "react";
import { enter } from "../lib/motion";
import { useDocumentTitle } from "../lib/title";
import { Backdrop } from "./Backdrop";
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
    <div className="relative min-h-full bg-page text-fg-2">
      <Backdrop />
      <header className="relative mx-auto flex max-w-3xl items-center gap-3 px-5 py-5">
        <Link href="/" className="flex items-center gap-2.5 font-semibold text-fg">
          <img src="/favicon.svg" alt="" className="size-8 rounded-lg" />
          Present Me
        </Link>
        <span className="flex-1" />
        <ThemeToggle />
        <Link
          href="/"
          className="rounded-xl bg-surface-2 px-3.5 py-2 text-sm font-medium text-fg transition-colors duration-150 hover:bg-surface-4"
        >
          Start presenting
        </Link>
      </header>

      {/* Rare page view: one calm entrance, no stagger. */}
      <motion.main
        variants={enter}
        initial="hidden"
        animate="show"
        className="relative mx-auto max-w-3xl px-5 pt-6 pb-16"
      >
        <h1 className="text-3xl font-bold tracking-tight text-fg sm:text-4xl">{title}</h1>
        {updated && <p className="mt-2 text-sm text-subtle">Last updated {updated}</p>}
        {intro && <div className="mt-4 text-lg text-fg-2">{intro}</div>}
        <article className="mt-10 space-y-4 leading-relaxed [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-2 [&_a:hover]:text-accent [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-fg [&_h3]:mt-6 [&_h3]:font-semibold [&_h3]:text-fg [&_li]:pl-1 [&_strong]:text-fg [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
          {children}
        </article>
      </motion.main>

      <SiteFooter className="relative border-t border-line px-5 py-8" />
    </div>
  );
}
