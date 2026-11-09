/** Static colored backdrop for the presenter and viewer screens. Decorative, no motion. */
export function Backdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_40rem_at_0%_-10%,oklch(0.42_0.16_275/0.45),transparent_70%),radial-gradient(50rem_40rem_at_105%_110%,oklch(0.45_0.17_320/0.28),transparent_70%)]"
    />
  );
}

/** Glow + hairline used around the live slide. */
export const stageShadow =
  "shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_30px_80px_-24px_oklch(0.5_0.2_280/0.55)]";

/** Frosted glass surface for panels and the control dock. */
export const glass =
  "bg-white/[0.06] backdrop-blur-xl shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_12px_32px_-12px_rgba(0,0,0,0.6)]";
