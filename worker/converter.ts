import { Container, getRandom } from "@cloudflare/containers";
import type { Env } from "./env";
import { itemKey, pdfKey } from "./r2";

/** LibreOffice (headless) in a Cloudflare Container. See container/Dockerfile. */
export class PptxConverter extends Container<Env> {
  defaultPort = 8080;
  sleepAfter = "5m";
}

/** Converts an uploaded PPTX to PDF and stores it next to the original. Returns null on success, or an error message. */
export async function convertPptx(env: Env, code: string, itemId: string): Promise<string | null> {
  const src = await env.BUCKET.get(itemKey(code, itemId));
  if (!src) return "Uploaded file not found";
  try {
    const stub = await getRandom(env.PPTX_CONVERTER, 3);
    const res = await stub.fetch(
      new Request("http://converter/convert", {
        method: "POST",
        body: src.body,
        headers: { "Content-Type": "application/octet-stream", "Content-Length": String(src.size) },
      }),
    );
    if (!res.ok || !res.body)
      return `Conversion failed (${res.status}): ${(await res.text()).slice(0, 200)}`;
    const pdf = await res.arrayBuffer();
    await env.BUCKET.put(pdfKey(code, itemId), pdf, {
      httpMetadata: { contentType: "application/pdf" },
    });
    return null;
  } catch (err) {
    return `Conversion service unavailable: ${err instanceof Error ? err.message : String(err)}`;
  }
}
