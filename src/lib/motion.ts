import type { Transition, Variants } from "motion/react";

/** Strong ease-out: fast start, long gentle settle. Never use bare `ease`. */
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

/** Production default: smooth deceleration, no overshoot. */
export const spring: Transition = { type: "spring", duration: 0.45, bounce: 0 };
/** Tool UI (editor): under 300ms. */
export const springFast: Transition = { type: "spring", duration: 0.28, bounce: 0 };

/** Enter: opacity + small rise + blur ("materializing"). Exit is subtler than enter. */
export const enter: Variants = {
  hidden: { opacity: 0, y: 8, filter: "blur(4px)" },
  show: { opacity: 1, y: 0, filter: "blur(0px)", transition: spring },
};

/** Parent that staggers its `enter` children. */
export const stagger = (gap = 0.06, delay = 0.04): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: gap, delayChildren: delay } },
});

/** Contextual label/icon swap (copy → copied). */
export const swap = {
  initial: { opacity: 0, scale: 0.9, filter: "blur(4px)" },
  animate: { opacity: 1, scale: 1, filter: "blur(0px)" },
  exit: { opacity: 0, scale: 0.9, filter: "blur(4px)" },
  transition: { duration: 0.16, ease: EASE_OUT },
} as const;
