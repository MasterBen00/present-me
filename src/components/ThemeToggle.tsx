import { AnimatePresence, motion } from "motion/react";
import { swap } from "../lib/motion";
import { type ThemePref, useTheme } from "../lib/theme";
import { Monitor, Moon, Sun } from "./icons";

const OPTIONS: { value: ThemePref; label: string; Icon: typeof Sun }[] = [
  { value: "system", label: "System", Icon: Monitor },
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
];

/**
 * `segmented`: three labelled options (footer).
 * `compact`: one icon button that cycles System → Light → Dark (toolbars).
 * Switching is instant; only the compact icon crossfades so the change is noticed.
 */
export function ThemeToggle({
  variant = "compact",
  className = "",
}: {
  variant?: "compact" | "segmented";
  className?: string;
}) {
  const [pref, setPref] = useTheme();

  if (variant === "segmented") {
    return (
      <div
        role="radiogroup"
        aria-label="Theme"
        className={`inline-flex items-center gap-0.5 rounded-full bg-surface-2 p-0.5 ${className}`}
      >
        {OPTIONS.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={pref === value}
            title={`${label} theme`}
            onClick={() => setPref(value)}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${
              pref === value
                ? "bg-elevated text-fg shadow-[0_1px_2px_var(--shadow),0_0_0_1px_var(--line)]"
                : "text-muted hover:text-fg"
            }`}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>
    );
  }

  const i = OPTIONS.findIndex((o) => o.value === pref);
  const current = OPTIONS[i];
  const next = OPTIONS[(i + 1) % OPTIONS.length];
  return (
    <button
      type="button"
      onClick={() => setPref(next.value)}
      title={`Theme: ${current.label} (switch to ${next.label})`}
      aria-label={`Theme: ${current.label}. Switch to ${next.label}`}
      className={`inline-flex size-10 items-center justify-center rounded-xl text-fg-2 hover:bg-surface-3 hover:text-fg ${className}`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={current.value} {...swap} className="flex">
          <current.Icon />
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
