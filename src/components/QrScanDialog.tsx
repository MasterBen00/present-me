import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { EASE_OUT, spring } from "../lib/motion";
import { X } from "./icons";

const SCAN_MS = 200;
/** Longest side of the frame handed to the decoder: plenty for a QR, cheap to scan. */
const MAX_SIDE = 720;

type Decode = (frame: HTMLCanvasElement, ctx: CanvasRenderingContext2D) => Promise<string | null>;

interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type DetectorCtor = new (o: { formats: string[] }) => Detector;

/** The browser's own detector where it exists, otherwise a JS decoder loaded on demand. */
async function loadDecoder(): Promise<Decode> {
  const Native = (globalThis as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  if (Native) {
    try {
      const detector = new Native({ formats: ["qr_code"] });
      return async (frame) => (await detector.detect(frame))[0]?.rawValue ?? null;
    } catch {
      // QR not supported by this detector: fall through.
    }
  }
  const { default: jsQR } = await import("jsqr");
  return async (frame, ctx) => {
    const img = ctx.getImageData(0, 0, frame.width, frame.height);
    return jsQR(img.data, img.width, img.height)?.data ?? null;
  };
}

function cameraError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Camera access was blocked. Allow the camera for this site, or type the code instead.";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "No camera was found on this device. Type the code instead.";
  if (name === "NotReadableError") return "The camera is in use by another app.";
  return "The camera couldn't be started. Type the code instead.";
}

/**
 * Camera dialog that reads a viewer QR code. `parse` turns the scanned text into a presentation
 * code, or null when the QR isn't one of ours; scanning continues until it finds a match.
 */
export function QrScanDialog({
  open,
  onClose,
  onCode,
  parse,
}: {
  open: boolean;
  onClose: () => void;
  onCode: (code: string) => void;
  parse: (text: string) => string | null;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [foreign, setForeign] = useState(false);
  // Latest callbacks, so the camera isn't restarted when the parent re-renders.
  const cb = useRef({ onCode, parse });
  useEffect(() => {
    cb.current = { onCode, parse };
  });

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let stop = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fail = (m: string) => !stop && setError(m);

    const run = async () => {
      if (!navigator.mediaDevices?.getUserMedia)
        return fail("This browser can't use the camera here. Type the code instead.");
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
      } catch (e) {
        return fail(cameraError(e));
      }
      const video = videoRef.current;
      if (stop || !video) return stream.getTracks().forEach((t) => t.stop());
      video.srcObject = stream;
      await video.play().catch(() => {});

      let decode: Decode;
      try {
        decode = await loadDecoder();
      } catch {
        return fail("The QR reader couldn't be loaded. Type the code instead.");
      }
      const frame = document.createElement("canvas");
      const ctx = frame.getContext("2d", { willReadFrequently: true });
      if (!ctx) return fail("The QR reader couldn't be started. Type the code instead.");

      const tick = async () => {
        if (stop) return;
        const w = video.videoWidth;
        const h = video.videoHeight;
        if (w && h) {
          const k = Math.min(1, MAX_SIDE / Math.max(w, h));
          frame.width = Math.round(w * k);
          frame.height = Math.round(h * k);
          ctx.drawImage(video, 0, 0, frame.width, frame.height);
          const text = await decode(frame, ctx).catch(() => null);
          if (stop) return;
          if (text) {
            const code = cb.current.parse(text);
            if (code) return cb.current.onCode(code);
            setForeign(true);
          }
        }
        timer = setTimeout(tick, SCAN_MS);
      };
      void tick();
    };
    void run();

    return () => {
      stop = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      setError(null);
      setForeign(false);
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="scan-title"
            initial={{ opacity: 0, scale: 0.96, y: 8, filter: "blur(4px)" }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.98, filter: "blur(2px)", transition: { duration: 0.12 } }}
            transition={spring}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-elevated p-5 shadow-[0_0_0_1px_var(--line-2),0_24px_48px_-12px_var(--shadow)]"
          >
            <div className="flex items-center gap-3">
              <h2 id="scan-title" className="flex-1 text-lg font-semibold text-fg">
                Scan the QR code
              </h2>
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-3 hover:text-fg"
              >
                <X />
              </button>
            </div>

            <div className="relative mt-4 aspect-square overflow-hidden rounded-xl bg-black">
              <video
                ref={videoRef}
                muted
                playsInline
                className={`h-full w-full object-cover ${error ? "hidden" : ""}`}
              />
              {error ? (
                <p
                  role="alert"
                  className="flex h-full items-center justify-center px-6 text-center text-sm text-slate-300"
                >
                  {error}
                </p>
              ) : (
                // Aiming frame.
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-[14%] rounded-2xl shadow-[0_0_0_2px_rgba(255,255,255,0.85),0_0_0_999px_rgba(0,0,0,0.35)]"
                />
              )}
            </div>

            <p role="status" className="mt-3 text-center text-sm text-muted">
              {foreign && !error
                ? "That QR code isn't a Present Me viewer link. Try the one on the presenter's screen."
                : "Point the camera at the QR code on the presenter's screen."}
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
