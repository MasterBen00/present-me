import { useEffect, useRef, useState } from "react";
import type { DeckItem, MediaState } from "../../shared/protocol";
import { fileUrl } from "../lib/api";
import { getPdf } from "../lib/pdf";
import { renderPptxSlide } from "../lib/pptx";
import { EmbedSlide, HtmlSlide } from "./InteractiveSlides";

export interface SlideRendererProps {
  code: string;
  item: DeckItem;
  page: number;
  media?: MediaState;
  role: "presenter" | "viewer";
  onPdfPages?: (pages: number) => void;
  /** serverNow - Date.now() in ms, used for media sync. */
  offset?: number;
  /** Presenter: report media play/pause/seek. */
  onMedia?: (playing: boolean, time: number) => void;
  /** Static preview (thumbnails): no players. */
  thumb?: boolean;
}

function expectedTime(media: MediaState | undefined, offset: number): number {
  if (!media) return 0;
  return (
    media.time + (media.playing ? Math.max(0, (Date.now() + offset - media.updatedAt) / 1000) : 0)
  );
}

function Placeholder({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full w-full items-center justify-center p-2 text-center text-sm text-slate-400">
      {children}
    </div>
  );
}

export function SlideRenderer(props: SlideRendererProps) {
  const { item, thumb } = props;
  if (item.status !== "ready") {
    return (
      <Placeholder>{item.status === "error" ? (item.error ?? "Error") : "Uploading…"}</Placeholder>
    );
  }
  switch (item.type) {
    case "pdf":
      return <PdfSlide key={item.id} {...props} />;
    case "pptx":
      return <PptxSlide key={item.id} {...props} />;
    case "image":
      return (
        <img
          src={fileUrl(props.code, item)}
          alt={item.name}
          className="h-full w-full object-contain"
          draggable={false}
        />
      );
    case "video":
      return thumb ? (
        <Placeholder>▶ {item.name}</Placeholder>
      ) : (
        <VideoSlide key={item.id} {...props} />
      );
    case "youtube":
      return thumb ? (
        <Placeholder>▶ YouTube</Placeholder>
      ) : (
        <YouTubeSlide key={item.id} {...props} />
      );
    case "html":
      return <HtmlSlide key={item.id} code={props.code} item={item} thumb={thumb} />;
    case "embed":
      return <EmbedSlide key={item.id} item={item} thumb={thumb} />;
  }
}

function PdfSlide({ code, item, page, onPdfPages }: SlideRendererProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [err, setErr] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const url = fileUrl(code, item);
  const cb = useRef(onPdfPages);
  cb.current = onPdfPages;

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let dead = false;
    getPdf(url)
      .then((doc) => {
        if (dead) return;
        setTotal(doc.numPages);
        cb.current?.(doc.numPages);
      })
      .catch((e: unknown) => !dead && setErr(e instanceof Error ? e.message : "Failed to load"));
    return () => {
      dead = true;
    };
  }, [url]);

  useEffect(() => {
    if (!size.w || !size.h || !total) return;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    getPdf(url)
      .then(async (doc) => {
        const pg = await doc.getPage(Math.min(Math.max(1, page), doc.numPages));
        if (cancelled) return;
        const base = pg.getViewport({ scale: 1 });
        const scale = Math.min(size.w / base.width, size.h / base.height);
        const dpr = window.devicePixelRatio || 1;
        const vp = pg.getViewport({ scale: scale * dpr });
        const canvas = canvasRef.current;
        if (!canvas) return;
        // Render offscreen first so the old page stays visible until the new one is ready.
        const off = document.createElement("canvas");
        off.width = Math.floor(vp.width);
        off.height = Math.floor(vp.height);
        const ctx = off.getContext("2d");
        if (!ctx) return;
        const t = pg.render({ canvas: off, canvasContext: ctx, viewport: vp });
        task = t;
        await t.promise;
        if (cancelled) return;
        canvas.width = off.width;
        canvas.height = off.height;
        canvas.style.width = `${off.width / dpr}px`;
        canvas.style.height = `${off.height / dpr}px`;
        canvas.getContext("2d")?.drawImage(off, 0, 0);
      })
      .catch((e: unknown) => {
        if (!cancelled && !(e instanceof Error && e.name === "RenderingCancelledException")) {
          setErr(e instanceof Error ? e.message : "Render failed");
        }
      });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [url, page, size.w, size.h, total]);

  return (
    <div ref={boxRef} className="flex h-full w-full items-center justify-center overflow-hidden">
      {err ? <Placeholder>{err}</Placeholder> : <canvas ref={canvasRef} className="bg-white" />}
    </div>
  );
}

function PptxSlide({ code, item, page, thumb }: SlideRendererProps) {
  const url = fileUrl(code, item);
  const slide = Math.max(1, Math.min(page, item.pages || page));
  const [shown, setShown] = useState<{ slide: number; src: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let dead = false;
    renderPptxSlide(url, slide).then(
      (src) => {
        if (dead) return;
        setErr(null);
        setShown({ slide, src });
      },
      (e: unknown) => !dead && setErr(e instanceof Error ? e.message : "Render failed"),
    );
    // Warm the next slide so advancing is instant.
    if (!thumb && slide < item.pages) renderPptxSlide(url, slide + 1).catch(() => {});
    return () => {
      dead = true;
    };
  }, [url, slide, item.pages, thumb]);

  if (err) return <Placeholder>{err}</Placeholder>;
  // Keep the previous slide visible until the next one is ready.
  if (!shown) return <Placeholder>{thumb ? "" : "Rendering slide…"}</Placeholder>;
  return (
    <img
      src={shown.src}
      alt={`${item.name}, slide ${shown.slide}`}
      className="h-full w-full object-contain"
      draggable={false}
    />
  );
}

function VideoSlide({ code, item, media, role, offset = 0, onMedia }: SlideRendererProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const [blocked, setBlocked] = useState(false);
  // Viewers start muted (browsers only allow muted autoplay) until they tap for sound.
  const [muted, setMuted] = useState(role !== "presenter");
  const isPresenter = role === "presenter";

  useEffect(() => {
    if (isPresenter) return;
    const v = ref.current;
    if (!v || !media) return;
    const t = expectedTime(media, offset);
    if (Math.abs(v.currentTime - t) > 1) v.currentTime = t;
    if (media.playing) {
      if (v.paused) {
        v.play().then(
          () => setBlocked(false),
          () => setBlocked(true),
        );
      }
    } else if (!v.paused) {
      v.pause();
    }
  }, [media, offset, isPresenter]);

  const report = () => {
    const v = ref.current;
    if (isPresenter && v && onMedia) onMedia(!v.paused, v.currentTime);
  };

  return (
    <div className="relative flex h-full w-full items-center justify-center bg-black">
      <video
        ref={ref}
        src={fileUrl(code, item)}
        className="max-h-full max-w-full"
        controls={isPresenter}
        muted={!isPresenter && muted}
        playsInline
        preload="auto"
        onPlay={report}
        onPause={report}
        onSeeked={report}
      />
      {!isPresenter && blocked && (
        <button
          className="absolute inset-0 flex items-center justify-center bg-black/60 text-lg font-medium text-white"
          onClick={() => {
            const v = ref.current;
            if (!v) return;
            v.muted = false;
            setMuted(false);
            v.currentTime = expectedTime(media, offset);
            void v.play().then(() => setBlocked(false));
          }}
        >
          Tap to enable sound / play
        </button>
      )}
      {!isPresenter && !blocked && muted && media?.playing && (
        <SoundButton
          onClick={() => {
            if (ref.current) ref.current.muted = false;
            setMuted(false);
          }}
        />
      )}
    </div>
  );
}

/** Shown to viewers while a playing video is muted. */
function SoundButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="absolute bottom-4 left-4 z-10 inline-flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-sm font-medium text-white shadow-[0_0_0_1px_rgba(255,255,255,0.15)] backdrop-blur hover:bg-black/85"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M11 5 6 9H2v6h4l5 4z" />
        <path d="m23 9-6 6M17 9l6 6" />
      </svg>
      Tap for sound
    </button>
  );
}

// ---- YouTube ----

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(s: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getPlayerState(): number;
  mute(): void;
  unMute(): void;
  destroy(): void;
}
interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      playerVars: Record<string, number | string>;
      events: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytPromise: Promise<YTNamespace> | null = null;
function loadYT(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytPromise) {
    ytPromise = new Promise((resolve) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve(window.YT!);
      };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    });
  }
  return ytPromise;
}

const YT_PLAYING = 1;
const YT_PAUSED = 2;

function YouTubeSlide({ item, media, role, offset = 0, onMedia }: SlideRendererProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState(false);
  // Viewers start muted (browsers only allow muted autoplay) until they tap for sound.
  const [muted, setMuted] = useState(role !== "presenter");
  const isPresenter = role === "presenter";
  const latest = useRef({ media, offset, onMedia });
  latest.current = { media, offset, onMedia };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let dead = false;
    // YT.Player replaces this element with its iframe.
    const el = document.createElement("div");
    el.className = "h-full w-full";
    host.appendChild(el);
    void loadYT().then((YT) => {
      if (dead) return;
      playerRef.current = new YT.Player(el, {
        videoId: item.youtubeId ?? "",
        playerVars: {
          enablejsapi: 1,
          controls: isPresenter ? 1 : 0,
          disablekb: isPresenter ? 0 : 1,
          playsinline: 1,
          rel: 0,
          origin: location.origin,
        },
        events: {
          onReady: () => {
            if (!isPresenter) playerRef.current?.mute();
            setReady(true);
          },
          onStateChange: (e) => {
            const p = playerRef.current;
            if (!p || !isPresenter) return;
            if (e.data === YT_PLAYING || e.data === YT_PAUSED) {
              latest.current.onMedia?.(e.data === YT_PLAYING, p.getCurrentTime());
            }
          },
        },
      });
    });
    return () => {
      dead = true;
      playerRef.current?.destroy();
      playerRef.current = null;
      // Always empty the host. If the API hadn't loaded yet, the placeholder would otherwise stay
      // and push the next player's iframe out of view (seen with React's dev double-mount).
      host.replaceChildren();
      setReady(false);
    };
  }, [item.youtubeId, isPresenter]);

  useEffect(() => {
    if (isPresenter || !ready || !media) return;
    const p = playerRef.current;
    if (!p) return;
    const t = expectedTime(media, offset);
    if (Math.abs(p.getCurrentTime() - t) > 1) p.seekTo(t, true);
    if (media.playing) {
      p.playVideo();
      const timer = setTimeout(() => {
        if (playerRef.current && playerRef.current.getPlayerState() !== YT_PLAYING)
          setBlocked(true);
      }, 1500);
      return () => clearTimeout(timer);
    }
    p.pauseVideo();
    setBlocked(false);
  }, [media, offset, ready, isPresenter]);

  return (
    <div className="relative h-full w-full bg-black">
      <div
        ref={hostRef}
        className="h-full w-full [&>div]:h-full [&>div]:w-full [&_iframe]:h-full [&_iframe]:w-full"
      />
      {!isPresenter && blocked && (
        <button
          className="absolute inset-0 flex items-center justify-center bg-black/60 text-lg font-medium text-white"
          onClick={() => {
            const p = playerRef.current;
            if (!p) return;
            p.unMute();
            p.seekTo(expectedTime(latest.current.media, latest.current.offset), true);
            p.playVideo();
            setBlocked(false);
            setMuted(false);
          }}
        >
          Tap to enable sound / play
        </button>
      )}
      {!isPresenter && !blocked && muted && ready && media?.playing && (
        <SoundButton
          onClick={() => {
            playerRef.current?.unMute();
            setMuted(false);
          }}
        />
      )}
    </div>
  );
}
