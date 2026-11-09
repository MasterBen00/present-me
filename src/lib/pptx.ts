// Renders .pptx slides in the browser with pptx-glimpse (no server-side conversion).
// Each slide becomes an SVG shown through <img>, so nothing embedded in the deck can run scripts.
// The library is loaded on demand to keep it out of the main bundle.

type Glimpse = typeof import("pptx-glimpse");

let glimpse: Promise<Glimpse> | null = null;
const loadGlimpse = () => (glimpse ??= import("pptx-glimpse"));

const bytesCache = new Map<string, Promise<Uint8Array>>();
const slideCache = new Map<string, Promise<string>>();

function getBytes(url: string): Promise<Uint8Array> {
  let p = bytesCache.get(url);
  if (!p) {
    p = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`Failed to load presentation (${r.status})`);
      return new Uint8Array(await r.arrayBuffer());
    });
    p.catch(() => bytesCache.delete(url));
    bytesCache.set(url, p);
  }
  return p;
}

/** Returns a blob: URL of the slide as SVG. `slide` is 1-based. Results are cached. */
export function renderPptxSlide(url: string, slide: number): Promise<string> {
  const key = `${url}#${slide}`;
  let p = slideCache.get(key);
  if (!p) {
    p = (async () => {
      const [{ convertPptxToSvg }, bytes] = await Promise.all([loadGlimpse(), getBytes(url)]);
      // The library may consume the buffer, so hand it a copy.
      const report = await convertPptxToSvg(bytes.slice(), { slides: [slide] });
      const svg = report.slides[0]?.svg;
      if (!svg) throw new Error(`Slide ${slide} could not be rendered`);
      return URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    })();
    p.catch(() => slideCache.delete(key));
    slideCache.set(key, p);
  }
  return p;
}

/** Counts slides in a local .pptx (used at upload). Throws if the file can't be parsed. */
export async function countPptxSlides(file: Blob): Promise<number> {
  const { convertPptxToSvg } = await loadGlimpse();
  const report = await convertPptxToSvg(new Uint8Array(await file.arrayBuffer()));
  if (!report.slides.length) throw new Error("No slides found in this presentation");
  return report.slides.length;
}
