import { useEffect, useState } from "react";
import type { DeckItem } from "../../shared/protocol";
import { fileUrl } from "../lib/api";

/*
 * Interactive slides. Everyone (presenter and each viewer) gets their own live copy;
 * only the slide itself is synced, not what people do inside it.
 *
 * Security: uploaded/pasted HTML is untrusted. It runs via srcdoc in a sandbox WITHOUT
 * allow-same-origin, so it gets an opaque origin and can't read this app's storage
 * (where presenter keys live), cookies or DOM, and can't navigate the page.
 */

const HTML_SANDBOX =
  "allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads";
// External sites are already cross-origin, so they may keep their own origin (logins, storage).
const EMBED_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation allow-downloads";

const htmlCache = new Map<string, Promise<string>>();
function getHtml(url: string): Promise<string> {
  let p = htmlCache.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`Couldn't load this page (${r.status})`);
      return r.text();
    });
    p.catch(() => htmlCache.delete(url));
    htmlCache.set(url, p);
  }
  return p;
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-sm text-slate-400">
      {children}
    </div>
  );
}

export function HtmlSlide({
  code,
  item,
  thumb,
}: {
  code: string;
  item: DeckItem;
  thumb?: boolean;
}) {
  const url = fileUrl(code, item);
  const [html, setHtml] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (thumb) return;
    let dead = false;
    getHtml(url).then(
      (h) => !dead && setHtml(h),
      (e: unknown) => !dead && setErr(e instanceof Error ? e.message : "Couldn't load this page"),
    );
    return () => {
      dead = true;
    };
  }, [url, thumb]);

  // Thumbnails don't run the page (it could be heavy, play audio, etc.).
  if (thumb)
    return (
      <Note>
        <span className="text-lg">⚡</span>
        <span className="truncate">Interactive</span>
      </Note>
    );
  if (err) return <Note>{err}</Note>;
  if (html === null) return <Note>Loading interactive slide…</Note>;
  return (
    <iframe
      title={item.name}
      srcDoc={html}
      sandbox={HTML_SANDBOX}
      allow="fullscreen; clipboard-write; autoplay"
      referrerPolicy="no-referrer"
      className="h-full w-full border-0 bg-white"
    />
  );
}

export function EmbedSlide({ item, thumb }: { item: DeckItem; thumb?: boolean }) {
  const host = (() => {
    try {
      return new URL(item.url ?? "").hostname;
    } catch {
      return "website";
    }
  })();

  if (thumb || !item.url)
    return (
      <Note>
        <span className="text-lg">🌐</span>
        <span className="max-w-full truncate">{host}</span>
      </Note>
    );

  return (
    <div className="relative h-full w-full bg-white">
      <iframe
        title={item.name}
        src={item.url}
        sandbox={EMBED_SANDBOX}
        allow="fullscreen; clipboard-write; autoplay; encrypted-media; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        className="h-full w-full border-0"
      />
      {/* Many sites refuse to be framed; this is the way out when they do. */}
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-xs font-medium text-white shadow-[0_0_0_1px_rgba(255,255,255,0.15)] backdrop-blur hover:bg-black/85"
      >
        Open {host} ↗
      </a>
    </div>
  );
}
