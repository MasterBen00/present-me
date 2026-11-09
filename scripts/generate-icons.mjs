// Rasterizes the brand SVGs in brand/ into the PNGs under public/.
// Usage: node scripts/generate-icons.mjs [path/to/Arial.ttf] [path/to/Arial Bold.ttf]
// Re-run after editing anything in brand/. Output is committed, so this isn't part of the build.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { initWasm, Resvg } from "@resvg/resvg-wasm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
await initWasm(await readFile(require.resolve("@resvg/resvg-wasm/index_bg.wasm")));

const fontPaths = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      "/System/Library/Fonts/Supplemental/Arial.ttf",
      "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    ];
const fontBuffers = await Promise.all(fontPaths.map((p) => readFile(p)));

async function render(src, out, width) {
  const svg = await readFile(join(root, "brand", src), "utf8");
  const png = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    font: { fontBuffers, defaultFontFamily: "Arial", loadSystemFonts: false },
  })
    .render()
    .asPng();
  await mkdir(dirname(join(root, "public", out)), { recursive: true });
  await writeFile(join(root, "public", out), png);
  console.log(`public/${out} (${width}px, ${png.length} bytes)`);
}

await render("mark.svg", "icons/favicon-32.png", 32);
await render("mark.svg", "icons/apple-touch-icon.png", 180);
await render("mark.svg", "icons/icon-192.png", 192);
await render("mark.svg", "icons/icon-512.png", 512);
await render("maskable.svg", "icons/maskable-512.png", 512);
await render("og.svg", "og.png", 1200);
