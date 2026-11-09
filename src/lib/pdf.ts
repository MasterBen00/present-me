import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

const cache = new Map<string, Promise<PDFDocumentProxy>>();

export function getPdf(url: string): Promise<PDFDocumentProxy> {
  let p = cache.get(url);
  if (!p) {
    p = pdfjs.getDocument({ url }).promise;
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}

export async function countPdfPages(file: Blob): Promise<number> {
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const n = doc.numPages;
  return n;
}
