import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { LIMITS } from "../../shared/protocol";
import type { DeckItem, ItemType, SessionMeta } from "../../shared/protocol";
import { api, uploadFile } from "../lib/api";
import { countPdfPages } from "../lib/pdf";
import { countPptxSlides } from "../lib/pptx";
import { navigate } from "../lib/nav";

function inferType(f: File): ItemType | null {
  const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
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
};

const fmtSize = (n?: number) =>
  n == null
    ? ""
    : n > 1048576
      ? `${(n / 1048576).toFixed(1)} MB`
      : `${Math.max(1, Math.round(n / 1024))} KB`;

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          window.prompt("Copy this:", text);
        }
      }}
      className="rounded-lg bg-slate-700 px-3 py-1.5 text-sm hover:bg-slate-600"
    >
      {done ? "Copied!" : label}
    </button>
  );
}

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
  const [yt, setYt] = useState("");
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
    if (!type || type === "youtube") return addError(`${file.name}: unsupported file type`);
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
        name: file.name,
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

  const addYoutube = async () => {
    const url = yt.trim();
    if (!url) return;
    try {
      await api.addItem(code, token, { type: "youtube", name: "YouTube video", url });
      setYt("");
      void refresh();
    } catch (e) {
      addError(e instanceof Error ? e.message : "Failed to add video");
    }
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
    try {
      setMeta(await api.update(code, token, { order }));
    } catch (e) {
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

  const statusBadge = (it: DeckItem, up?: UploadState) => {
    if (up?.error) return <span className="text-red-400">Error: {up.error}</span>;
    if (it.status === "uploading")
      return (
        <span className="text-amber-300">
          Uploading{up ? ` ${Math.round(up.progress * 100)}%` : "…"}
        </span>
      );
    if (it.status === "error")
      return <span className="text-red-400">Error{it.error ? `: ${it.error}` : ""}</span>;
    return (
      <span className="text-emerald-400">
        Ready
        {it.pages > 1 ? ` · ${it.pages} ${it.type === "pptx" ? "slides" : "pages"}` : ""}
      </span>
    );
  };

  const readyCount = meta.items.filter((i) => i.status === "ready").length;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <header className="flex flex-wrap items-center gap-3">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          aria-label="Title"
          className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-2xl font-bold outline-none hover:border-slate-700 focus:border-indigo-500"
        />
        <button
          onClick={onPresent}
          disabled={readyCount === 0}
          className="rounded-lg bg-indigo-600 px-5 py-2.5 font-medium hover:bg-indigo-500 disabled:opacity-40"
        >
          Start presenting
        </button>
      </header>

      {errors.length > 0 && (
        <div className="space-y-1 rounded-lg border border-red-900 bg-red-950/50 p-3 text-sm text-red-300">
          {errors.map((e, i) => (
            <p key={i}>{e}</p>
          ))}
          <button className="underline" onClick={() => setErrors([])}>
            Dismiss
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="space-y-4">
          <div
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
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
              drag
                ? "border-indigo-400 bg-indigo-950/40"
                : "border-slate-700 bg-slate-900 hover:border-slate-500"
            }`}
          >
            <p className="font-medium">Drop files here or click to browse</p>
            <p className="mt-1 text-sm text-slate-400">PDF, PowerPoint, images, videos</p>
            <input
              ref={fileRef}
              type="file"
              multiple
              hidden
              accept=".pdf,.pptx,image/*,video/*"
              onChange={(e) => {
                onFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void addYoutube();
            }}
            className="flex gap-2"
          >
            <input
              value={yt}
              onChange={(e) => setYt(e.target.value)}
              placeholder="Paste a YouTube URL"
              className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 outline-none focus:border-indigo-500"
            />
            <button className="rounded-lg bg-slate-700 px-4 py-2 hover:bg-slate-600">Add</button>
          </form>

          <ul className="space-y-2">
            {meta.items.length === 0 && (
              <li className="py-6 text-center text-slate-500">No content yet.</li>
            )}
            {meta.items.map((it, i) => (
              <li
                key={it.id}
                className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 p-3"
              >
                <span className="w-6 text-center text-sm text-slate-500">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{it.name}</p>
                  <p className="text-xs text-slate-400">
                    <span className="uppercase">{it.type}</span>
                    {it.size ? ` · ${fmtSize(it.size)}` : ""} · {statusBadge(it, uploads[it.id])}
                  </p>
                  {it.status === "uploading" && uploads[it.id] && !uploads[it.id].error && (
                    <div className="mt-1 h-1 overflow-hidden rounded bg-slate-700">
                      <div
                        className="h-full bg-indigo-500"
                        style={{ width: `${uploads[it.id].progress * 100}%` }}
                      />
                    </div>
                  )}
                </div>
                <button
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                  aria-label="Move up"
                  className="rounded px-2 py-1 hover:bg-slate-800 disabled:opacity-30"
                >
                  ↑
                </button>
                <button
                  onClick={() => move(i, 1)}
                  disabled={i === meta.items.length - 1}
                  aria-label="Move down"
                  className="rounded px-2 py-1 hover:bg-slate-800 disabled:opacity-30"
                >
                  ↓
                </button>
                <button
                  onClick={() => remove(it.id)}
                  aria-label="Delete"
                  className="rounded px-2 py-1 text-red-400 hover:bg-slate-800"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </section>

        <aside className="space-y-4">
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <h2 className="text-sm font-semibold text-slate-300">Share with viewers</h2>
            <p className="text-center font-mono text-5xl font-bold tracking-[0.2em]">{code}</p>
            {qr && (
              <img
                src={qr}
                alt="QR code for the viewer link"
                className="mx-auto size-48 rounded-lg bg-white"
              />
            )}
            <p className="break-all text-center text-xs text-slate-400">{viewerLink}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <CopyButton text={viewerLink} label="Copy viewer link" />
              <CopyButton text={code} label="Copy code" />
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-amber-900/60 bg-amber-950/30 p-4">
            <h2 className="text-sm font-semibold text-amber-300">Presenter link</h2>
            <p className="text-xs text-amber-200/80">
              Keep private. Anyone with this link can control and delete this presentation.
            </p>
            <CopyButton text={presenterLink} label="Copy presenter link" />
          </div>

          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 text-sm">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={meta.deleteOnEnd}
                onChange={(e) => toggleDelete(e.target.checked)}
                className="mt-0.5 size-4 accent-indigo-500"
              />
              <span>Delete everything when the presentation ends</span>
            </label>
            <p className="text-xs text-slate-400">
              Expires {new Date(meta.expiresAt).toLocaleString()}.
            </p>
            <button onClick={() => navigate("/")} className="text-xs text-slate-400 underline">
              Home
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
