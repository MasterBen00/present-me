// Domain-agnostic SEO: the same build is correct on any domain because absolute URLs
// (canonical, og:url, og:image, sitemap) come from the request's own origin.
import type { SessionMeta } from "../shared/protocol";
import { normalizeCode } from "./auth";
import type { Env } from "./env";
import { chargeLookup, lookupBlocked, lookupLimits } from "./lookup-limit";

const SITE = "Present Me";
const DEFAULT_TITLE = "Present Me · Live presentations, no sign-up";

interface PageMeta {
  title: string;
  description?: string;
  /** Path used for canonical / og:url. */
  path: string;
  noindex: boolean;
}

/** Public content pages: indexable, with their own title and description. */
const INFO_PAGES: { path: string; title: string; description: string }[] = [
  {
    path: "/about",
    title: `About · ${SITE}`,
    description:
      "Present Me lets you present slides live while your audience follows on their own screen. No accounts, no installs.",
  },
  {
    path: "/privacy",
    title: `Privacy Policy · ${SITE}`,
    description:
      "What Present Me stores, who can see it, and when it's deleted. No accounts, no tracking cookies, no analytics.",
  },
  {
    path: "/terms",
    title: `Terms of Service · ${SITE}`,
    description:
      "The terms for using Present Me: your content, acceptable use, retention and liability.",
  },
];

export function robotsTxt(origin: string): Response {
  // /v/ stays crawlable so social preview bots can read its tags; it's noindex via header instead.
  const body = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /p/",
    "Disallow: /api/",
    "Disallow: /ws/",
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    "",
  ].join("\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

export function sitemapXml(origin: string): Response {
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${origin}/</loc><changefreq>monthly</changefreq><priority>1.0</priority></url>
${INFO_PAGES.map((p) => `  <url><loc>${origin}${p.path}</loc><changefreq>yearly</changefreq><priority>0.5</priority></url>`).join("\n")}
</urlset>
`;
  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

/** Works out the title/description for a path. Viewer links get the presentation's title. */
async function pageMeta(env: Env, pathname: string, ip: string, origin: string): Promise<PageMeta> {
  const parts = pathname.split("/").filter(Boolean);

  if (parts[0] === "p") {
    // Presenter links are private: never indexed and never reveal session details.
    return { title: `Presenter · ${SITE}`, path: "/", noindex: true };
  }

  if (parts[0] === "v" && parts[1]) {
    let code: string | null = null;
    try {
      code = normalizeCode(decodeURIComponent(parts[1]));
    } catch {
      // Malformed percent-encoding: treat it like any other bad code.
    }
    if (!code) return { title: `Presentation not found · ${SITE}`, path: "/", noindex: true };
    // The title reveals whether a code exists, so this lookup is rate limited like the API
    // (own key, so page loads don't eat into a viewer's API budget). Over the limit: generic title.
    const limits = lookupLimits(env, origin);
    const key = `page:${ip}`;
    const generic: PageMeta = {
      title: `Join a presentation · ${SITE}`,
      path: `/v/${code}`,
      noindex: true,
    };
    if (await lookupBlocked(limits, key)) return generic;
    let meta: SessionMeta | null = null;
    try {
      const r = await env.SESSION.get(env.SESSION.idFromName(code)).getMeta();
      if (r.status === "ok") meta = r.meta;
    } catch {
      // Fall back to a generic title.
    }
    if (!(await chargeLookup(limits, key, code, meta !== null))) return generic;
    if (!meta)
      return { title: `Presentation not available · ${SITE}`, path: `/v/${code}`, noindex: true };
    return {
      title: `${meta.title} · Live on ${SITE}`,
      description: `Join “${meta.title}” and follow along live on any device. Code ${code}.`,
      path: `/v/${code}`,
      noindex: true,
    };
  }

  const info = INFO_PAGES.find((p) => p.path === `/${parts.join("/")}`);
  if (info)
    return { title: info.title, description: info.description, path: info.path, noindex: false };

  return { title: DEFAULT_TITLE, path: "/", noindex: false };
}

/** Serves the SPA HTML with absolute URLs and per-page meta filled in. */
export async function serveHtml(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const res = await env.ASSETS.fetch(request);
  if (!res.headers.get("Content-Type")?.includes("text/html")) return res;

  const origin = url.origin;
  const page = await pageMeta(
    env,
    url.pathname,
    request.headers.get("CF-Connecting-IP") ?? "local",
    origin,
  );
  const pageUrl = origin + page.path;

  const setContent = (value: string) => ({
    element(el: Element) {
      el.setAttribute("content", value);
    },
  });
  const fillOrigin = (attr: string) => ({
    element(el: Element) {
      const v = el.getAttribute(attr);
      if (v) el.setAttribute(attr, v.replaceAll("__ORIGIN__", origin));
    },
  });

  let rw = new HTMLRewriter()
    .on("[content*='__ORIGIN__']", fillOrigin("content"))
    .on("[href*='__ORIGIN__']", fillOrigin("href"))
    .on('link[rel="canonical"]', {
      element(el) {
        el.setAttribute("href", pageUrl);
      },
    })
    .on('meta[property="og:url"]', setContent(pageUrl))
    .on("title", {
      element(el) {
        el.setInnerContent(page.title);
      },
    })
    .on('meta[property="og:title"]', setContent(page.title))
    .on('meta[name="twitter:title"]', setContent(page.title))
    .on('meta[name="robots"]', setContent(page.noindex ? "noindex, nofollow" : "index, follow"))
    .on("script#ld-json", {
      element(el) {
        el.setInnerContent(
          JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebApplication",
            name: SITE,
            url: `${origin}/`,
            image: `${origin}/og.png`,
            applicationCategory: "BusinessApplication",
            operatingSystem: "Any",
            offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
          }),
        );
      },
    });

  if (page.description) {
    rw = rw
      .on('meta[name="description"]', setContent(page.description))
      .on('meta[property="og:description"]', setContent(page.description))
      .on('meta[name="twitter:description"]', setContent(page.description));
  }

  const out = rw.transform(res);
  const headers = new Headers(out.headers);
  // Titles can change per session, so don't let shared caches keep the HTML.
  headers.set("Cache-Control", "no-cache");
  if (page.noindex) headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return new Response(out.body, { status: out.status, headers });
}
