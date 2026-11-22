import { useState } from "react";
import { CodeIcon, Globe, YouTube } from "./icons";

type Tab = "youtube" | "embed" | "html";

const TABS: { id: Tab; label: string; Icon: typeof YouTube; tint: string }[] = [
  { id: "youtube", label: "YouTube", Icon: YouTube, tint: "text-red-500" },
  { id: "embed", label: "Website", Icon: Globe, tint: "text-teal-500" },
  { id: "html", label: "HTML code", Icon: CodeIcon, tint: "text-signal-500" },
];

const field =
  "w-full min-w-0 rounded-2xl border border-line-2 bg-field px-4 py-2.5 text-fg placeholder:text-subtle outline-none transition-colors duration-150 focus:border-brand-400";
const addBtn =
  "shrink-0 rounded-2xl bg-gradient-to-r from-brand-500 via-[#5b8cff] to-signal-500 px-4 py-2 text-sm font-semibold text-white hover:brightness-110 disabled:bg-none disabled:bg-surface-3 disabled:text-subtle";

/** Adds link- and code-based slides: YouTube, an embedded website, or pasted HTML. */
export function AddContentCard({
  onYoutube,
  onEmbed,
  onHtml,
}: {
  onYoutube: (url: string) => Promise<boolean>;
  onEmbed: (url: string) => Promise<boolean>;
  onHtml: (code: string, name: string) => Promise<boolean>;
}) {
  const [tab, setTab] = useState<Tab>("youtube");
  const [link, setLink] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<boolean>, reset: () => void) => {
    setBusy(true);
    const ok = await fn();
    setBusy(false);
    if (ok) reset();
  };

  return (
    <div className="rounded-[2rem] bg-surface-1 p-4 shadow-[0_0_0_1px_var(--line-2)] sm:p-5">
      <p className="mb-3 px-1 font-mono text-[10px] tracking-widest text-muted uppercase">
        Or add from a link
      </p>
      {/* Tab switch is instant: it's a mode change, not an event. */}
      <div
        role="tablist"
        aria-label="Add content"
        className="mb-4 grid grid-cols-3 gap-1 rounded-full bg-surface-2 p-1 sm:inline-grid"
      >
        {TABS.map(({ id, label, Icon, tint }) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-2 py-1.5 text-xs whitespace-nowrap sm:px-3.5 sm:text-sm ${
              tab === id
                ? "bg-elevated font-medium text-fg shadow-[0_0_0_1px_var(--line-2),0_4px_12px_-6px_var(--shadow)]"
                : "text-muted hover:text-fg"
            }`}
          >
            <Icon className={`size-4 ${tint}`} />
            {label}
          </button>
        ))}
      </div>

      {tab !== "html" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const url = link.trim();
            if (!url) return;
            void run(
              () => (tab === "youtube" ? onYoutube(url) : onEmbed(url)),
              () => setLink(""),
            );
          }}
        >
          <div className="flex gap-2">
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder={
                tab === "youtube"
                  ? "Paste a YouTube link"
                  : "https://… (CodePen, Figma, a form, any site)"
              }
              aria-label={tab === "youtube" ? "YouTube link" : "Website link"}
              inputMode="url"
              className={field}
            />
            <button disabled={!link.trim() || busy} className={addBtn}>
              {tab === "youtube" ? "Add video" : "Add website"}
            </button>
          </div>
          {tab === "embed" && (
            <p className="mt-2 px-1 text-xs text-muted">
              Everyone can use the site live. Some sites don't allow embedding; those still get an
              “Open” button.
            </p>
          )}
        </form>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!code.trim()) return;
            void run(
              () => onHtml(code, name.trim() || "Interactive HTML"),
              () => {
                setCode("");
                setName("");
              },
            );
          }}
        >
          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={
              '<!doctype html>\n<html>\n  <body>\n    <button onclick="this.textContent++">0</button>\n  </body>\n</html>'
            }
            aria-label="HTML code"
            rows={7}
            spellCheck={false}
            className={`${field} resize-y font-mono text-[13px] leading-relaxed`}
          />
          <div className="flex gap-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name (optional)"
              aria-label="Slide name"
              maxLength={120}
              className={field}
            />
            <button disabled={!code.trim() || busy} className={addBtn}>
              Add HTML
            </button>
          </div>
          <p className="px-1 text-xs text-muted">
            Scripts run in a sandbox. Everyone gets their own interactive copy. Tip: you can also
            drop an <span className="font-mono">.html</span> file above.
          </p>
        </form>
      )}
    </div>
  );
}
