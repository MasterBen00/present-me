import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { LIMITS } from "../../shared/protocol";
import { orientationOf } from "../../shared/protocol";
import type {
  DeckItem,
  FileItemType,
  ItemType,
  Orientation,
  SessionMeta,
} from "../../shared/protocol";
import { api, uploadFile } from "../lib/api";
import { countPdfPages } from "../lib/pdf";
import { countPptxSlides } from "../lib/pptx";
import { EASE_OUT, springFast } from "../lib/motion";
import { navigate } from "../lib/nav";
import { Backdrop, glass } from "./Backdrop";
import { CopyButton } from "./CopyButton";
import { AddContentCard } from "./AddContentCard";
import { ArrowDown, ArrowUp, Clock, Lock, Play, Trash, Upload, X } from "./icons";
import { SlideRenderer } from "./SlideRenderer";
import { Switch } from "./Switch";
import { ThemeToggle } from "./ThemeToggle";

function inferType(f: File): FileItemType | null {
  const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
  if (f.type === "text/html" || ext === "html" || ext === "htm") return "html";
  if (f.type === "application/pdf" || ext === "pdf") return "pdf";
  if (f.type.includes("presentationml") || ext === "pptx") return "pptx";
  if (
    f.type.startsWith("image/") ||
    ["png", "jpg", "jpeg", "gif", "webp", "avif", "svg"].includes(ext)
  )
    return "image";
  if (f.type.startsWith("video/") || ["mp4", "webm", "ogv", "ogg", "mov"].includes(ext))
    return "video";
  return null;
}

/** Some systems report an empty MIME type for these. */
const FALLBACK_MIME: Partial<Record<ItemType, string>> = {
  pdf: "application/pdf",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  html: "text/html",
};

const fmtSize = (n?: number) =>
  n == null
    ? ""
    : n > 1048576
      ? `${(n / 1048576).toFixed(n >= 10 * 1048576 ? 0 : 1)} MB`
      : `${Math.max(1, Math.round(n / 1024))} KB`;

interface UploadState {
  name: string;
  progress: number;
  error?: string;
}

interface Props {
  code: string;
  token: string;
  meta: SessionMeta;
  setMeta: (m: SessionMeta) => void;
  onPresent: () => void;
}

export function Editor({ code, token, meta, setMeta, onPresent }: Props) {
  const [uploads, setUploads] = useState<Record<string, UploadState>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [drag, setDrag] = useState(false);
  const [title, setTitle] = useState(meta.title);
  const [qr, setQr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const viewerLink = `${location.origin}/v/${code}`;
  const presenterLink = `${location.origin}/p/${code}/${token}`;

  useEffect(() => {
    let dead = false;
    QRCode.toDataURL(viewerLink, { margin: 1, width: 240 }).then(
      (u) => !dead && setQr(u),
      () => {},
    );
    return () => {
      dead = true;
    };
  }, [viewerLink]);

  const refresh = useCallback(
    () => api.getAdmin(code, token).then(setMeta, () => {}),
    [code, token, setMeta],
  );
  const addError = (m: string) => setErrors((e) => [...e, m]);

  const upload = async (file: File) => {
    const type = inferType(file);
    if (!type) return addError(`${file.name}: unsupported file type`);
    if (file.size > LIMITS[type].maxBytes)
      return addError(`${file.name}: too large (max ${fmtSize(LIMITS[type].maxBytes)})`);
    if (file.name.toLowerCase().endsWith(".ppt"))
      return addError(`${file.name}: old .ppt files aren't supported, save it as .pptx or PDF`);
    let id: string | null = null;
    try {
      // Count slides before uploading so an unreadable deck fails fast.
      let pptxSlides: number | undefined;
      if (type === "pptx") {
        try {
          pptxSlides = await countPptxSlides(file);
        } catch {
          return addError(
            `${file.name}: this presentation couldn't be read, try exporting it as PDF`,
          );
        }
      }
      const r = await api.addItem(code, token, {
        type,
        // "Quiz.html" reads better as "Quiz" in the deck.
        name: type === "html" ? file.name.replace(/\.html?$/i, "") || file.name : file.name,
        size: file.size,
        contentType: file.type || FALLBACK_MIME[type],
      });
      id = r.item.id;
      const itemId = id;
      setUploads((u) => ({ ...u, [itemId]: { name: file.name, progress: 0 } }));
      void refresh();
      if (r.upload) {
        await uploadFile(r.upload, file, (p) =>
          setUploads((u) => (u[itemId] ? { ...u, [itemId]: { ...u[itemId], progress: p } } : u)),
        );
      }
      const pages = type === "pdf" ? await countPdfPages(file) : pptxSlides;
      await api.completeItem(code, token, itemId, pages != null ? { pages } : {});
      setUploads((u) => {
        const { [itemId]: _, ...rest } = u;
        return rest;
      });
      void refresh();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Upload failed";
      if (id) {
        const itemId = id;
        setUploads((u) => ({ ...u, [itemId]: { name: file.name, progress: 0, error: msg } }));
      } else addError(`${file.name}: ${msg}`);
    }
  };

  const onFiles = (files: FileList | File[] | null) => {
    if (!files) return;
    for (const f of Array.from(files)) void upload(f);
  };

  const addLink = async (type: "youtube" | "embed", url: string): Promise<boolean> => {
    try {
      await api.addItem(code, token, {
        type,
        name: type === "youtube" ? "YouTube video" : "",
        url,
      });
      void refresh();
      return true;
    } catch (e) {
      addError(e instanceof Error ? e.message : "Couldn't add that link");
      return false;
    }
  };

  /** Pasted HTML is stored exactly like an uploaded .html file. */
  const addHtmlCode = async (html: string, name: string): Promise<boolean> => {
    const file = new File([html], `${name.replace(/\.html?$/i, "")}.html`, { type: "text/html" });
    if (file.size > LIMITS.html.maxBytes) {
      addError(`HTML is too large (max ${fmtSize(LIMITS.html.maxBytes)})`);
      return false;
    }
    await upload(file);
    return true;
  };

  const remove = async (id: string) => {
    try {
      setMeta(await api.deleteItem(code, token, id));
      setUploads((u) => {
        const { [id]: _, ...rest } = u;
        return rest;
      });
    } catch (e) {
      addError(e instanceof Error ? e.message : "Delete failed");
    }
  };

  const move = async (i: number, d: number) => {
    const order = meta.items.map((x) => x.id);
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    // Optimistic: move immediately so the layout animation starts on click, not after the round trip.
    const prev = meta;
    const byId = new Map(meta.items.map((x) => [x.id, x]));
    setMeta({ ...meta, items: order.map((id) => byId.get(id)!) });
    try {
      setMeta(await api.update(code, token, { order }));
    } catch (e) {
      setMeta(prev);
      addError(e instanceof Error ? e.message : "Reorder failed");
    }
  };

  const saveTitle = async () => {
    const t = title.trim();
    if (!t || t === meta.title) return setTitle(meta.title);
    try {
      setMeta(await api.update(code, token, { title: t }));
    } catch (e) {
      addError(e instanceof Error ? e.message : "Failed to save title");
    }
  };

  const toggleDelete = async (v: boolean) => {
    try {
      setMeta(await api.update(code, token, { deleteOnEnd: v }));
    } catch (e) {
      addError(e instanceof Error ? e.message : "Failed to save");
    }
  };

  const orientation = orientationOf(meta);
  const setOrientation = async (v: Orientation) => {
    if (v === orientation) return;
    const prev = meta;
    setMeta({ ...meta, orientation: v });
    try {
      setMeta(await api.update(code, token, { orientation: v }));
    } catch (e) {
      setMeta(prev);
      addError(e instanceof Error ? e.message : "Failed to save");
    }
  };

  const status = (it: DeckItem, up?: UploadState) => {
    if (up?.error) return <span className="text-danger">Failed: {up.error}</span>;
    if (it.status === "uploading")
      return (
        <span className="text-warn tabular-nums">
          Uploading{up ? ` ${Math.round(up.progress * 100)}%` : "…"}
        </span>
      );
    if (it.status === "error")
      return <span className="text-danger">Error{it.error ? `: ${it.error}` : ""}</span>;
    return (
      <span className="text-ok">
        Ready
        {it.pages > 1 ? ` · ${it.pages} ${it.type === "pptx" ? "slides" : "pages"}` : ""}
      </span>
    );
  };

  const ready = meta.items.filter((i) => i.status === "ready");
  const slideCount = ready.reduce(
    (n, i) => n + (i.type === "pdf" || i.type === "pptx" ? Math.max(1, i.pages) : 1),
    0,
  );

  return (
    <div className="relative min-h-full bg-page text-fg-2">
      <Backdrop />

      {/* ── Top bar ───────────────────────────────────────── */}
      <header className="sticky top-0 z-20 border-b border-line bg-page/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <button
            onClick={() => navigate("/")}
            title="Home"
            aria-label="Home"
            className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-[0_8px_20px_-8px_oklch(0.55_0.2_275/0.9)]"
          >
            <img src="/favicon.svg" alt="" className="size-9 rounded-xl" />
          </button>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={saveTitle}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            aria-label="Presentation title"
            maxLength={120}
            className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-lg font-semibold text-fg outline-none transition-colors duration-150 hover:border-line-2 focus:border-indigo-400 sm:text-xl"
          />
          <span className="hidden items-center gap-2 rounded-full bg-surface-2 px-3 py-1.5 text-xs sm:inline-flex">
            <span className="text-muted">Code</span>
            <span className="font-mono font-semibold tracking-widest text-fg">{code}</span>
          </span>
          <ThemeToggle className="shrink-0" />
          <button
            onClick={onPresent}
            disabled={ready.length === 0}
            title={
              ready.length === 0
                ? "Add at least one slide first"
                : meta.ended
                  ? "Reopen for viewers and present"
                  : "Start presenting"
            }
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 text-sm font-semibold text-white shadow-[0_10px_28px_-10px_oklch(0.55_0.2_275/0.9)] hover:from-indigo-400 hover:to-violet-400 disabled:from-surface-4 disabled:to-surface-4 disabled:text-muted disabled:shadow-none"
          >
            <Play className="size-3.5" />
            <span className="hidden sm:inline">
              {meta.ended ? "Present again" : "Start presenting"}
            </span>
            <span className="sm:hidden">Present</span>
          </button>
        </div>
      </header>

      <main className="relative mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[1fr_360px]">
        {/* ── Content ──────────────────────────────────────── */}
        <section className="min-w-0 space-y-5">
          {meta.ended && (
            <div
              role="status"
              className="rounded-2xl bg-amber-500/[0.07] p-4 text-sm shadow-[0_0_0_1px_rgba(245,158,11,0.25)]"
            >
              <p className="font-semibold text-warn">This presentation has ended</p>
              <p className="mt-0.5 text-warn-soft">
                You can still edit the deck. Viewers see an ended screen until you present again.
              </p>
            </div>
          )}
          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              onFiles(e.dataTransfer.files);
            }}
            onClick={() => fileRef.current?.click()}
            className={`group relative cursor-pointer overflow-hidden rounded-3xl border-2 border-dashed px-6 py-10 text-center outline-none transition-colors duration-150 focus-visible:border-indigo-400 sm:py-12 ${
              drag
                ? "border-indigo-400 bg-indigo-500/10"
                : "border-line-2 bg-surface-1 hover:border-line-3 hover:bg-surface-2"
            }`}
          >
            <div
              className={`mx-auto flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-[0_12px_32px_-10px_oklch(0.55_0.2_275/0.9)] transition-transform duration-200 ease-[var(--ease-out-strong)] ${
                drag ? "-translate-y-1" : ""
              }`}
            >
              <Upload className="size-6" />
            </div>
            <p className="mt-4 text-lg font-semibold text-fg">
              {drag ? "Drop to add to your deck" : "Drop files to add slides"}
            </p>
            <p className="mt-1 text-sm text-muted">
              or{" "}
              <span className="font-medium text-accent group-hover:underline">
                browse your computer
              </span>
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2 text-xs">
              {(["pdf", "pptx", "image", "video", "html"] as const).map((t) => (
                <span key={t} className={`rounded-full px-2.5 py-1 ${TYPE_STYLE[t].chip}`}>
                  {TYPE_STYLE[t].label} · up to {fmtSize(LIMITS[t].maxBytes)}
                </span>
              ))}
            </div>
            <input
              ref={fileRef}
              type="file"
              multiple
              hidden
              accept=".pdf,.pptx,.html,.htm,image/*,video/*"
              onChange={(e) => {
                onFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>

          <AddContentCard
            onYoutube={(url) => addLink("youtube", url)}
            onEmbed={(url) => addLink("embed", url)}
            onHtml={addHtmlCode}
          />

          <AnimatePresence initial={false}>
            {errors.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: -6, filter: "blur(4px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, filter: "blur(2px)", transition: { duration: 0.12 } }}
                transition={springFast}
                role="alert"
                className="flex items-start gap-3 rounded-2xl bg-rose-500/10 p-4 text-sm text-danger shadow-[0_0_0_1px_rgba(244,63,94,0.3)]"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  {errors.map((e, i) => (
                    <p key={i}>{e}</p>
                  ))}
                </div>
                <button
                  onClick={() => setErrors([])}
                  aria-label="Dismiss errors"
                  className="rounded-lg p-1 text-danger hover:bg-surface-3"
                >
                  <X />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <div>
            <div className="mb-3 flex items-baseline justify-between px-1">
              <h2 className="font-semibold text-fg">Your deck</h2>
              <p className="text-sm text-muted tabular-nums">
                {meta.items.length} item{meta.items.length === 1 ? "" : "s"} · {slideCount} slide
                {slideCount === 1 ? "" : "s"}
              </p>
            </div>

            {meta.items.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line-2 px-6 py-10 text-center">
                <p className="text-fg-2">Nothing here yet</p>
                <p className="mt-1 text-sm text-subtle">
                  Add a PDF or PowerPoint above. Images, videos and YouTube links become single
                  slides.
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {/* New items materialize, removed ones fade out quietly, and reordering animates
                    position so you can see where an item went. */}
                <AnimatePresence initial={false} mode="popLayout">
                  {meta.items.map((it, i) => {
                    const up = uploads[it.id];
                    return (
                      <motion.li
                        key={it.id}
                        layout="position"
                        initial={{ opacity: 0, y: 8, filter: "blur(4px)" }}
                        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                        exit={{
                          opacity: 0,
                          scale: 0.98,
                          filter: "blur(2px)",
                          transition: { duration: 0.15, ease: EASE_OUT },
                        }}
                        transition={springFast}
                        className={`flex items-center gap-3 rounded-2xl p-2 pr-3 ${glass}`}
                      >
                        <div
                          data-theme="dark"
                          className={`relative shrink-0 overflow-hidden rounded-xl bg-black ${
                            orientation === "portrait"
                              ? "aspect-[9/16] w-12 sm:w-14"
                              : "aspect-video w-24 sm:w-32"
                          }`}
                        >
                          {it.status === "ready" ? (
                            <SlideRenderer code={code} item={it} page={1} role="viewer" thumb />
                          ) : (
                            <div className="flex h-full items-center justify-center text-subtle">
                              <Upload />
                            </div>
                          )}
                          <span className="absolute top-1 left-1 rounded-md bg-black/70 px-1.5 text-[11px] font-medium text-white tabular-nums">
                            {i + 1}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-fg">{it.name}</p>
                          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                            <span
                              className={`rounded-full px-2 py-0.5 ${TYPE_STYLE[it.type].chip}`}
                            >
                              {TYPE_STYLE[it.type].label}
                            </span>
                            {it.size ? <span>{fmtSize(it.size)}</span> : null}
                            {status(it, up)}
                          </p>
                          {it.status === "uploading" && up && !up.error && (
                            <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-3">
                              <div
                                className="h-full origin-left rounded-full bg-gradient-to-r from-indigo-400 to-violet-400 transition-transform duration-200 ease-linear"
                                style={{ transform: `scaleX(${up.progress})` }}
                              />
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-col gap-0.5 sm:flex-row sm:gap-1">
                          <button
                            onClick={() => move(i, -1)}
                            disabled={i === 0}
                            aria-label="Move up"
                            className={iconBtn}
                          >
                            <ArrowUp />
                          </button>
                          <button
                            onClick={() => move(i, 1)}
                            disabled={i === meta.items.length - 1}
                            aria-label="Move down"
                            className={iconBtn}
                          >
                            <ArrowDown />
                          </button>
                        </div>
                        <button
                          onClick={() => remove(it.id)}
                          aria-label={`Remove ${it.name}`}
                          className={`${iconBtn} hover:!bg-rose-500/15 hover:!text-danger`}
                        >
                          <Trash />
                        </button>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            )}
          </div>
        </section>

        {/* ── Sidebar ──────────────────────────────────────── */}
        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <section className={`rounded-3xl p-5 ${glass}`}>
            <p className="text-[11px] font-medium tracking-wider text-muted uppercase">
              Audience joins with
            </p>
            <p className="mt-1 bg-gradient-to-r from-fg to-accent bg-clip-text font-mono text-4xl font-bold tracking-[0.18em] text-transparent">
              {code}
            </p>
            <div className="mt-4 flex items-center gap-4">
              {qr && (
                <img
                  src={qr}
                  alt="QR code for the viewer link"
                  className="size-28 shrink-0 rounded-xl bg-white p-1.5"
                />
              )}
              <div className="min-w-0 space-y-2">
                <p className="text-xs break-all text-muted">{viewerLink}</p>
                <div className="flex flex-wrap gap-2">
                  <CopyButton text={viewerLink} label="Link" />
                  <CopyButton text={code} label="Code" />
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-3xl bg-amber-500/[0.07] p-5 shadow-[0_0_0_1px_rgba(245,158,11,0.25)]">
            <p className="flex items-center gap-2 text-sm font-semibold text-warn">
              <Lock /> Your presenter link
            </p>
            <p className="mt-1 text-xs text-warn-soft">
              This is the only key to control and delete this presentation. Save it somewhere
              private; there's no account to recover it.
            </p>
            <CopyButton text={presenterLink} label="Copy presenter link" className="mt-3" />
          </section>

          <section className={`space-y-4 rounded-3xl p-5 ${glass}`}>
            <div>
              <p className="text-sm text-fg-2">Viewer layout</p>
              <p className="text-xs text-muted">The shape of the slide area on every screen.</p>
              <div
                role="radiogroup"
                aria-label="Viewer layout"
                className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1"
              >
                {(["landscape", "portrait"] as const).map((o) => (
                  <button
                    key={o}
                    type="button"
                    role="radio"
                    aria-checked={orientation === o}
                    onClick={() => setOrientation(o)}
                    className={`flex h-9 items-center justify-center gap-2 rounded-lg text-sm font-medium ${
                      orientation === o
                        ? "bg-indigo-500 text-white"
                        : "text-fg-2 hover:bg-surface-3 hover:text-fg"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`rounded-[3px] border-2 border-current ${
                        o === "landscape" ? "h-3 w-5" : "h-5 w-3"
                      }`}
                    />
                    {o === "landscape" ? "Landscape" : "Portrait"}
                  </button>
                ))}
              </div>
            </div>
            <Switch
              checked={meta.deleteOnEnd}
              onChange={toggleDelete}
              label="Delete everything when it ends"
              hint="Off: viewers can revisit until it expires."
            />
            <p className="flex items-center gap-2 text-xs text-muted">
              <Clock className="size-3.5" />
              Expires{" "}
              {new Date(meta.expiresAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
            </p>
          </section>
        </aside>
      </main>
    </div>
  );
}

const iconBtn =
  "inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface-3 hover:text-fg disabled:opacity-25 disabled:hover:bg-transparent";

const TYPE_STYLE: Record<DeckItem["type"], { label: string; chip: string }> = {
  pdf: { label: "PDF", chip: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
  pptx: { label: "PowerPoint", chip: "bg-orange-500/15 text-orange-700 dark:text-orange-300" },
  image: { label: "Image", chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  video: { label: "Video", chip: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  youtube: { label: "YouTube", chip: "bg-red-500/15 text-red-700 dark:text-red-300" },
  html: { label: "Interactive", chip: "bg-violet-500/15 text-violet-700 dark:text-violet-300" },
  embed: { label: "Website", chip: "bg-teal-500/15 text-teal-700 dark:text-teal-300" },
};
