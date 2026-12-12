import "server-only";
import type { Asset } from "./types";
import { getJson, type SearchOpts } from "./stock-http";
import { blockedDomains } from "./blocked-domains-store";
import { isBlockedUrl } from "./blocked-domains";

/**
 * Image search through official APIs (no scraping):
 *  - Openverse: openly licensed images (CC / public domain) from Flickr, museums, Wikimedia…
 *  - Wikimedia Commons: MediaWiki Action API, files namespace.
 *  - Brave Search: web image results ranked by relevance (needs BRAVE_API_KEY).
 * Each asks for 20 results in the provider's relevance order, drops results from blocked
 * domains (stock/news agencies) and tiny or portrait images, and keeps the order.
 */

export type WebImageProvider = "openverse" | "wikimedia" | "brave";

const MIN_WIDTH = 1000;
const WANT = 20;

const stripHtml = (s: string | undefined) =>
  (s ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Keep landscape-ish, large enough images; unknown sizes pass (they're checked on download). */
const sizeOk = (w?: number | null, h?: number | null) => !w || !h || (w >= MIN_WIDTH && w >= h * 0.9);

// ---------- Openverse ----------

type OpenverseImage = {
  id: string;
  title?: string;
  url: string;
  thumbnail?: string;
  width?: number | null;
  height?: number | null;
  creator?: string | null;
  license: string;
  license_version?: string | null;
  foreign_landing_url?: string | null;
  source?: string;
  provider?: string;
  mature?: boolean;
};

async function openverse(query: string, perProvider: number, opts: SearchOpts): Promise<Asset[]> {
  const q = encodeURIComponent(query.slice(0, 200));
  const d = await getJson<{ results: OpenverseImage[] }>(
    "openverse",
    `openverse|image|${query.toLowerCase()}|${WANT}`,
    `https://api.openverse.org/v1/images/?q=${q}&page_size=${WANT}&license_type=commercial,modification&mature=false`,
    {},
    opts,
  );
  return d.results
    .filter((r) => !r.mature && sizeOk(r.width, r.height))
    .slice(0, perProvider * 2)
    .map((r) => {
      const lic = `CC ${r.license.toUpperCase()}${r.license_version ? " " + r.license_version : ""}`.replace("CC PDM", "Dominio público").replace("CC CC0", "CC0");
      return {
        id: `openverse-${r.id}`,
        provider: "openverse" as const,
        type: "image" as const,
        src: r.url,
        remoteUrl: r.url,
        thumb: r.thumbnail || r.url,
        width: r.width ?? undefined,
        height: r.height ?? undefined,
        credit: `${r.creator || "Autor desconocido"} · ${lic} · vía ${r.source || r.provider || "Openverse"}`,
        pageUrl: r.foreign_landing_url || undefined,
      };
    });
}

// ---------- Wikimedia Commons ----------

type WikiPage = {
  pageid: number;
  title: string;
  index: number;
  imageinfo?: {
    url: string;
    thumburl?: string;
    width: number;
    height: number;
    mime: string;
    descriptionurl: string;
    extmetadata?: Record<string, { value: string }>;
  }[];
};

/** upload.wikimedia.org/wikipedia/commons/a/ab/Name.jpg -> .../commons/thumb/a/ab/Name.jpg/480px-Name.jpg */
function commonsThumb(url: string, width: number) {
  const clean = url.split("?")[0];
  const m = clean.match(/^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+)$/);
  if (!m) return clean;
  return `${m[1]}/thumb/${m[2]}/${m[3]}/${m[4]}/${width}px-${m[4]}`;
}

async function wikimedia(query: string, perProvider: number, opts: SearchOpts): Promise<Asset[]> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    generator: "search",
    gsrsearch: `filetype:bitmap ${query.slice(0, 200)}`,
    gsrnamespace: "6",
    gsrlimit: String(WANT),
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiextmetadatafilter: "Artist|LicenseShortName|UsageTerms",
    iiurlwidth: "1920",
    maxlag: "5",
  });
  const d = await getJson<{ query?: { pages?: WikiPage[] } }>(
    "wikimedia",
    `wikimedia|image|${query.toLowerCase()}|${WANT}`,
    `https://commons.wikimedia.org/w/api.php?${params}`,
    {},
    opts,
  );
  const pages = [...(d.query?.pages ?? [])].sort((a, b) => a.index - b.index);
  return pages
    .flatMap((p) => {
      const ii = p.imageinfo?.[0];
      if (!ii || !/^image\/(jpeg|png|webp)$/.test(ii.mime) || !sizeOk(ii.width, ii.height)) return [];
      const meta = ii.extmetadata ?? {};
      const artist =
        stripHtml(meta.Artist?.value)
          .replace(/\[\d+\]/g, "")
          .replace(/\(\s*[,\s]*\)/g, "")
          .replace(/\s+([,.)])/g, "$1")
          .trim() || "Autor desconocido";
      const lic = stripHtml(meta.LicenseShortName?.value || meta.UsageTerms?.value) || "ver licencia";
      const src = (ii.thumburl || ii.url).split("?")[0];
      return [
        {
          id: `wikimedia-${p.pageid}`,
          provider: "wikimedia" as const,
          type: "image" as const,
          src,
          remoteUrl: src,
          thumb: commonsThumb(ii.url, 500), // Commons only serves standard thumbnail widths (250, 330, 500, 960, 1280…)
          width: ii.width,
          height: ii.height,
          credit: `${artist.slice(0, 80)} · ${lic} · Wikimedia Commons`,
          pageUrl: ii.descriptionurl,
        },
      ];
    })
    .slice(0, perProvider * 2);
}

// ---------- Brave Search ----------

type BraveImage = {
  title?: string;
  url: string; // page where the image was found
  source?: string;
  confidence?: "low" | "medium" | "high";
  thumbnail?: { src: string; width?: number; height?: number };
  properties?: { url?: string; width?: number; height?: number };
};

async function brave(query: string, perProvider: number, opts: SearchOpts, blocked: string[]): Promise<Asset[]> {
  const key = process.env.BRAVE_API_KEY;
  if (!key) return [];
  const params = new URLSearchParams({ q: query.slice(0, 400), count: String(WANT), safesearch: "strict" });
  const d = await getJson<{ results?: BraveImage[] }>(
    "brave",
    `brave|image|${query.toLowerCase()}|${WANT}`,
    `https://api.search.brave.com/res/v1/images/search?${params}`,
    { "X-Subscription-Token": key, Accept: "application/json" },
    opts,
  );
  return (d.results ?? [])
    .filter((r) => r.properties?.url && r.confidence !== "low")
    .filter((r) => !isBlockedUrl(r.properties!.url, blocked) && !isBlockedUrl(r.url, blocked))
    .filter((r) => sizeOk(r.properties?.width, r.properties?.height))
    .slice(0, perProvider * 2)
    .map((r, i) => ({
      id: `brave-${Buffer.from(r.properties!.url!).toString("base64url").slice(-24)}-${i}`,
      provider: "brave" as const,
      type: "image" as const,
      src: r.properties!.url!,
      remoteUrl: r.properties!.url!,
      thumb: r.thumbnail?.src || r.properties!.url!,
      width: r.properties?.width,
      height: r.properties?.height,
      credit: `${r.source || new URL(r.url).hostname} (comprueba la licencia)`,
      pageUrl: r.url,
    }));
}

/** Results in the provider's relevance order, blocked domains removed. */
export async function searchWebImages(
  provider: WebImageProvider,
  query: string,
  perProvider: number,
  opts: SearchOpts,
): Promise<Asset[]> {
  const blocked = await blockedDomains();
  const list =
    provider === "openverse"
      ? await openverse(query, perProvider, opts)
      : provider === "wikimedia"
        ? await wikimedia(query, perProvider, opts)
        : await brave(query, perProvider, opts, blocked);
  return list.filter((a) => !isBlockedUrl(a.remoteUrl, blocked) && !isBlockedUrl(a.pageUrl, blocked)).slice(0, perProvider);
}
