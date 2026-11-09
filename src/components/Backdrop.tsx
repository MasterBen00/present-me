/** Static colored backdrop for the presenter and viewer screens. Decorative, no motion. */
export function Backdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_40rem_at_0%_-10%,var(--glow-1),transparent_70%),radial-gradient(50rem_40rem_at_105%_110%,var(--glow-2),transparent_70%)]"
    />
  );
}

/** Glow + hairline used around the live slide. */
export const stageShadow =
  "shadow-[0_0_0_1px_var(--line),0_30px_80px_-24px_oklch(0.5_0.2_280/0.55)]";

/** Frosted glass surface for panels and the control dock. */
export const glass =
  "bg-surface-glass backdrop-blur-xl shadow-[0_0_0_1px_var(--line),0_12px_32px_-12px_var(--shadow)]";
