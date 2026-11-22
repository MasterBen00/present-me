import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { LIMITS } from "../../shared/protocol";
import { orientationOf } from "../../shared/protocol";
import type {
  ClientMessage,
  DeckItem,
  Poll,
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
import { Backdrop } from "./Backdrop";
import { CopyButton } from "./CopyButton";
import { AddContentCard } from "./AddContentCard";
import { EditorPolls } from "./EditorPolls";
import { ChevronLeft, ChevronRight, Clock, Lock, Play, Trash, Upload, X } from "./icons";
import { SlideRenderer } from "./SlideRenderer";
import { Switch } from "./Switch";
import { ThemeToggle } from "./ThemeToggle";
import { BrandMark } from "./Brand";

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
  polls: Poll[];
  send: (m: ClientMessage) => void;
  connected: boolean;
}

export function Editor({ code, token, meta, setMeta, onPresent, polls, send, connected }: Props) {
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
      <header className="sticky top-0 z-20 border-b border-line bg-page/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
          <button
            onClick={() => navigate("/")}
            title="Home"
            aria-label="Home"
            className="shrink-0 rounded-[30%] transition-transform hover:-rotate-6"
          >
            <BrandMark className="size-10" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="hidden px-2 font-mono text-[10px] tracking-widest text-subtle uppercase sm:block">
              Deck · {code}
            </p>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              aria-label="Presentation title"
              maxLength={120}
              className="w-full min-w-0 rounded-lg border border-transparent bg-transparent px-2 py-0.5 font-display text-lg font-bold tracking-tight text-fg outline-none transition-colors duration-150 hover:border-line-2 focus:border-brand-400 sm:text-xl"
            />
          </div>
          <ThemeToggle className="shrink-0 !rounded-full" />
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
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-gradient-to-r from-brand-500 via-[#5b8cff] to-signal-500 pr-5 pl-4 text-sm font-semibold text-white shadow-[0_12px_28px_-12px_rgb(124_108_255/0.9)] hover:brightness-110 disabled:bg-none disabled:bg-surface-4 disabled:text-muted disabled:shadow-none"
          >
            <span className="inline-flex size-6 items-center justify-center rounded-full bg-white/20">
              <Play className="size-3" />
            </span>
            <span className="hidden sm:inline">
              {meta.ended ? "Present again" : "Start presenting"}
            </span>
            <span className="sm:hidden">Present</span>
          </button>
        </div>
      </header>

      <main className="relative mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[1fr_340px] lg:gap-8 lg:py-8">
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
            className={`group relative cursor-pointer overflow-hidden rounded-[2rem] p-5 outline-none transition-[background-color,box-shadow] duration-150 focus-visible:shadow-[0_0_0_2px_var(--color-brand-400)] sm:p-6 ${
              drag
                ? "bg-brand-500/10 shadow-[0_0_0_2px_var(--color-brand-400)]"
                : "bg-surface-1 shadow-[0_0_0_1px_var(--line-2)] hover:bg-surface-2"
            }`}
          >
            <div
              aria-hidden
              className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-gradient-to-br from-brand-500/25 to-signal-400/20 blur-3xl"
            />
            <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
              <div
                className={`flex size-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 via-[#5b8cff] to-signal-400 text-white shadow-[0_14px_32px_-12px_rgb(124_108_255/0.9)] transition-transform duration-200 ease-[var(--ease-out-strong)] ${
                  drag ? "-translate-y-1 rotate-3" : "group-hover:-rotate-3"
                }`}
              >
                <Upload className="size-6" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display text-xl font-bold text-fg">
                  {drag ? "Drop to add to your deck" : "Add slides"}
                </p>
                <p className="mt-0.5 text-sm text-muted">
                  Drag files anywhere here, or pick them from your computer.
                </p>
              </div>
              <span className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-fg px-5 text-sm font-semibold text-page transition-transform group-hover:scale-[1.03]">
                Browse files
              </span>
            </div>
            <div className="relative mt-5 flex flex-wrap gap-1.5 text-[11px]">
              {(["pdf", "pptx", "image", "video", "html"] as const).map((t) => (
                <span
                  key={t}
                  className={`rounded-full px-2.5 py-1 font-medium ${TYPE_STYLE[t].chip}`}
                >
                  {TYPE_STYLE[t].label} · {fmtSize(LIMITS[t].maxBytes)}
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
            <div className="mb-4 flex items-end justify-between gap-3 px-1">
              <div>
                <p className="font-mono text-[10px] tracking-widest text-subtle uppercase">
                  Running order
                </p>
                <h2 className="text-2xl font-bold text-fg">Your deck</h2>
              </div>
              <p className="rounded-full bg-surface-2 px-3 py-1 text-xs text-muted tabular-nums shadow-[0_0_0_1px_var(--line)]">
                {meta.items.length} item{meta.items.length === 1 ? "" : "s"} · {slideCount} slide
                {slideCount === 1 ? "" : "s"}
              </p>
            </div>

            {meta.items.length === 0 ? (
              <div className="grid place-items-center rounded-[2rem] border-2 border-dashed border-line-2 px-6 py-14 text-center">
                <div className="mb-4 grid grid-cols-3 gap-1.5 opacity-60" aria-hidden>
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-8 w-12 rounded-md bg-surface-3" />
                  ))}
                </div>
                <p className="font-display text-lg font-bold text-fg">Your deck is empty</p>
                <p className="mt-1 max-w-sm text-sm text-subtle">
                  Add a PDF or PowerPoint above. Images, videos and YouTube links become single
                  slides.
                </p>
              </div>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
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
                        className="group/card overflow-hidden rounded-3xl bg-surface-1 shadow-[0_0_0_1px_var(--line-2)] transition-shadow hover:shadow-[0_0_0_1px_var(--line-3),0_18px_40px_-24px_var(--shadow)]"
                      >
                        <div
                          data-theme="dark"
                          className={`relative overflow-hidden bg-black ${
                            orientation === "portrait" ? "aspect-[4/3]" : "aspect-video"
                          }`}
                        >
                          <div
                            className={`absolute inset-0 ${
                              orientation === "portrait" ? "mx-auto aspect-[9/16] h-full" : ""
                            }`}
                          >
                            {it.status === "ready" ? (
                              <SlideRenderer code={code} item={it} page={1} role="viewer" thumb />
                            ) : (
                              <div className="flex h-full items-center justify-center text-subtle">
                                <Upload className="size-6" />
                              </div>
                            )}
                          </div>
                          <span className="absolute top-2.5 left-2.5 inline-flex size-7 items-center justify-center rounded-full bg-black/70 font-mono text-xs font-semibold text-white tabular-nums backdrop-blur">
                            {i + 1}
                          </span>
                          <div className="absolute top-2 right-2 flex gap-1 rounded-full bg-black/60 p-1 opacity-100 backdrop-blur transition-opacity sm:opacity-0 sm:group-hover/card:opacity-100 sm:group-focus-within/card:opacity-100">
                            <button
                              onClick={() => move(i, -1)}
                              disabled={i === 0}
                              aria-label="Move earlier"
                              className={overlayBtn}
                            >
                              <ChevronLeft />
                            </button>
                            <button
                              onClick={() => move(i, 1)}
                              disabled={i === meta.items.length - 1}
                              aria-label="Move later"
                              className={overlayBtn}
                            >
                              <ChevronRight />
                            </button>
                            <button
                              onClick={() => remove(it.id)}
                              aria-label={`Remove ${it.name}`}
                              className={`${overlayBtn} hover:!bg-rose-500 hover:!text-white`}
                            >
                              <Trash />
                            </button>
                          </div>
                          {it.status === "uploading" && up && !up.error && (
                            <div className="absolute inset-x-0 bottom-0 h-1 bg-white/10">
                              <div
                                className="h-full origin-left bg-gradient-to-r from-brand-400 to-signal-400 transition-transform duration-200 ease-linear"
                                style={{ transform: `scaleX(${up.progress})` }}
                              />
                            </div>
                          )}
                        </div>
                        <div className="p-3.5">
                          <p className="truncate font-medium text-fg">{it.name}</p>
                          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                            <span
                              className={`rounded-full px-2 py-0.5 font-medium ${TYPE_STYLE[it.type].chip}`}
                            >
                              {TYPE_STYLE[it.type].label}
                            </span>
                            {it.size ? <span>{fmtSize(it.size)}</span> : null}
                            {status(it, up)}
                          </p>
                        </div>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            )}
          </div>

          <EditorPolls polls={polls} send={send} connected={connected} />
        </section>

        {/* ── Sidebar ──────────────────────────────────────── */}
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <section className="relative overflow-hidden rounded-[2rem] bg-elevated p-5 shadow-[0_0_0_1px_var(--line-2),0_30px_60px_-36px_var(--shadow)]">
            <div
              aria-hidden
              className="pointer-events-none absolute -top-20 -left-10 size-56 rounded-full bg-gradient-to-br from-brand-500/25 to-signal-400/15 blur-3xl"
            />
            <div className="relative">
              <p className="flex items-center gap-2 font-mono text-[10px] tracking-widest text-muted uppercase">
                <span className="size-1.5 rounded-full bg-ok" /> Audience joins with
              </p>
              <div className="mt-3 grid grid-cols-6 gap-1.5" aria-label={`Code ${code}`}>
                {code.split("").map((ch, i) => (
                  <span
                    key={i}
                    className="flex h-12 items-center justify-center rounded-xl bg-surface-2 font-mono text-xl font-bold text-fg shadow-[0_0_0_1px_var(--line-2)]"
                  >
                    {ch}
                  </span>
                ))}
              </div>
              <div className="mt-4 flex items-center gap-4 rounded-2xl bg-surface-1 p-3 shadow-[0_0_0_1px_var(--line)]">
                {qr && (
                  <img
                    src={qr}
                    alt="QR code for the viewer link"
                    className="size-24 shrink-0 rounded-xl bg-white p-1.5"
                  />
                )}
                <div className="min-w-0 space-y-2">
                  <p className="font-mono text-[11px] break-all text-muted">{viewerLink}</p>
                  <div className="flex flex-wrap gap-2">
                    <CopyButton text={viewerLink} label="Link" />
                    <CopyButton text={code} label="Code" />
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-[2rem] bg-amber-500/[0.07] p-5 shadow-[0_0_0_1px_rgba(245,158,11,0.25)]">
            <p className="flex items-center gap-2 text-sm font-semibold text-warn">
              <span className="inline-flex size-7 items-center justify-center rounded-full bg-amber-500/15">
                <Lock className="size-3.5" />
              </span>
              Your presenter link
            </p>
            <p className="mt-2 text-xs leading-relaxed text-warn-soft">
              The only key to control and delete this presentation. Save it somewhere private;
              there's no account to recover it.
            </p>
            <CopyButton text={presenterLink} label="Copy presenter link" className="mt-3" />
          </section>

          <section className="space-y-5 rounded-[2rem] bg-surface-1 p-5 shadow-[0_0_0_1px_var(--line-2)]">
            <p className="font-mono text-[10px] tracking-widest text-muted uppercase">Settings</p>
            <div>
              <p className="text-sm font-medium text-fg-2">Viewer layout</p>
              <p className="text-xs text-muted">The shape of the slide area on every screen.</p>
              <div
                role="radiogroup"
                aria-label="Viewer layout"
                className="mt-3 grid grid-cols-2 gap-2"
              >
                {(["landscape", "portrait"] as const).map((o) => (
                  <button
                    key={o}
                    type="button"
                    role="radio"
                    aria-checked={orientation === o}
                    onClick={() => setOrientation(o)}
                    className={`flex flex-col items-center gap-2 rounded-2xl py-3 text-xs font-medium ${
                      orientation === o
                        ? "bg-brand-500/12 text-fg shadow-[0_0_0_2px_var(--color-brand-400)]"
                        : "bg-surface-2 text-fg-2 shadow-[0_0_0_1px_var(--line)] hover:bg-surface-3 hover:text-fg"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`rounded-[4px] border-2 ${
                        orientation === o ? "border-brand-400" : "border-current"
                      } ${o === "landscape" ? "h-5 w-8" : "h-8 w-5"}`}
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
            <p className="flex items-center gap-2 border-t border-line pt-4 text-xs text-muted">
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

const overlayBtn =
  "inline-flex size-7 items-center justify-center rounded-full text-white/85 hover:bg-white/20 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent";

const TYPE_STYLE: Record<DeckItem["type"], { label: string; chip: string }> = {
  pdf: { label: "PDF", chip: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
  pptx: { label: "PowerPoint", chip: "bg-orange-500/15 text-orange-700 dark:text-orange-300" },
  image: { label: "Image", chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  video: { label: "Video", chip: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  youtube: { label: "YouTube", chip: "bg-red-500/15 text-red-700 dark:text-red-300" },
  html: { label: "Interactive", chip: "bg-signal-500/15 text-signal-700 dark:text-signal-300" },
  embed: { label: "Website", chip: "bg-teal-500/15 text-teal-700 dark:text-teal-300" },
};
