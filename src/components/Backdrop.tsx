/** Static colored backdrop for the presenter and viewer screens. Decorative, no motion. */
export function Backdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_40rem_at_100%_-10%,var(--glow-1),transparent_65%),radial-gradient(50rem_36rem_at_-10%_100%,var(--glow-2),transparent_65%)]"
    />
  );
}

/** Glow + hairline used around the live slide. */
export const stageShadow = "shadow-[0_0_0_1px_var(--line),0_30px_80px_-24px_rgb(124_108_255/0.5)]";

/** Frosted glass surface for panels and the control dock. */
export const glass =
  "bg-surface-glass backdrop-blur-xl shadow-[0_0_0_1px_var(--line),0_12px_32px_-12px_var(--shadow)]";
