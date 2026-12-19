import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import type { Asset, AssetType } from "./types";
import { assertProjectExists, fileUrl } from "./store";
import { ensureProjectSubdir } from "./uploads";
import { newId } from "./scenes";
import type { StockProvider } from "./ratelimit";
import { getJson, QuotaError, stockConfigured, type SearchOpts } from "./stock-http";
import { searchWebImages } from "./web-images";
import { EXT, fetchMedia } from "./safe-fetch";
import { blockedDomains } from "./blocked-domains-store";
import { probeDuration } from "./whisper";

type PexelsPhoto = {
  id: number;
  width: number;
  height: number;
  url: string;
  photographer: string;
  src: { original: string; large2x: string; large: string; medium: string; landscape: string };
};
type PexelsVideo = {
  id: number;
  width: number;
  height: number;
  url: string;
  duration: number;
  image: string;
  user: { name: string };
  video_files: { link: string; width: number | null; height: number | null; file_type: string; quality: string }[];
};
type PixabayImage = {
  id: number;
  pageURL: string;
  imageWidth: number;
  imageHeight: number;
  largeImageURL: string;
  webformatURL: string;
  previewURL: string;
  user: string;
};
type PixabayVideo = {
  id: number;
  pageURL: string;
  duration: number;
  user: string;
  videos: Record<"large" | "medium" | "small" | "tiny", { url: string; width: number; height: number; thumbnail?: string; size: number }>;
};

export { QuotaError, stockConfigured, type SearchOpts } from "./stock-http";

async function pexels(query: string, type: AssetType, perPage: number, opts: SearchOpts): Promise<Asset[]> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return [];
  const q = encodeURIComponent(query);
  if (type === "image") {
    const d = await getJson<{ photos: PexelsPhoto[] }>(
      "pexels",
      `pexels|image|${query.toLowerCase()}|${perPage}`,
      `https://api.pexels.com/v1/search?query=${q}&orientation=landscape&per_page=${perPage}`,
      { Authorization: key },
      opts,
    );
    return d.photos.map((p) => ({
      id: `pexels-img-${p.id}`,
      provider: "pexels",
      type: "image",
      src: p.src.large2x,
      remoteUrl: p.src.large2x,
      thumb: p.src.medium,
      width: p.width,
      height: p.height,
      credit: `${p.photographer} en Pexels`,
      pageUrl: p.url,
    }));
  }
  const d = await getJson<{ videos: PexelsVideo[] }>(
    "pexels",
    `pexels|video|${query.toLowerCase()}|${perPage}`,
    `https://api.pexels.com/videos/search?query=${q}&orientation=landscape&per_page=${perPage}`,
    { Authorization: key },
    opts,
  );
  return d.videos.flatMap((v) => {
    const files = v.video_files
      .filter((f) => f.file_type === "video/mp4" && f.width && f.height && f.width >= f.height)
      .sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
    const file = files.find((f) => (f.width ?? 0) <= 1920) ?? files[files.length - 1];
    if (!file) return [];
    return [
      {
        id: `pexels-vid-${v.id}`,
        provider: "pexels" as const,
        type: "video" as const,
        src: file.link,
        remoteUrl: file.link,
        thumb: v.image,
        width: file.width ?? v.width,
        height: file.height ?? v.height,
        duration: v.duration,
        credit: `${v.user.name} en Pexels`,
        pageUrl: v.url,
      },
    ];
  });
}

async function pixabay(query: string, type: AssetType, perPage: number, opts: SearchOpts): Promise<Asset[]> {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) return [];
  const q = encodeURIComponent(query.slice(0, 100));
  const n = Math.max(3, Math.min(200, perPage));
  if (type === "image") {
    const d = await getJson<{ hits: PixabayImage[] }>(
      "pixabay",
      `pixabay|image|${query.toLowerCase()}|${n}`,
      `https://pixabay.com/api/?key=${key}&q=${q}&image_type=photo&orientation=horizontal&safesearch=true&per_page=${n}`,
      {},
      opts,
    );
    return d.hits.map((h) => ({
      id: `pixabay-img-${h.id}`,
      provider: "pixabay",
      type: "image",
      src: h.largeImageURL,
      remoteUrl: h.largeImageURL,
      thumb: h.webformatURL,
      width: h.imageWidth,
      height: h.imageHeight,
      credit: `${h.user} en Pixabay`,
      pageUrl: h.pageURL,
    }));
  }
  const d = await getJson<{ hits: PixabayVideo[] }>(
    "pixabay",
    `pixabay|video|${query.toLowerCase()}|${n}`,
    `https://pixabay.com/api/videos/?key=${key}&q=${q}&safesearch=true&per_page=${n}`,
    {},
    opts,
  );
  return d.hits.flatMap((h) => {
    const v = h.videos.large?.url && h.videos.large.width <= 1920 ? h.videos.large : h.videos.medium;
    if (!v?.url || v.width < v.height) return [];
    return [
      {
        id: `pixabay-vid-${h.id}`,
        provider: "pixabay" as const,
        type: "video" as const,
        src: v.url,
        remoteUrl: v.url,
        thumb: h.videos.medium?.thumbnail || h.videos.small?.thumbnail || "",
        width: v.width,
        height: v.height,
        duration: h.duration,
        credit: `${h.user} en Pixabay`,
        pageUrl: h.pageURL,
      },
    ];
  });
}

export type SearchResult = { results: Asset[]; errors: string[]; blocked: QuotaError[] };

/** Search the providers that have quota and interleave results so neither dominates (each keeps its own relevance order). */
export async function searchStock(
  query: string,
  type: AssetType,
  perProvider = 6,
  providers: StockProvider[] = ["pexels", "pixabay"],
  opts: SearchOpts = {},
): Promise<SearchResult> {
  const cfg = stockConfigured();
  const active = providers.filter((p) => cfg[p]);
  const errors: string[] = [];
  const blocked: QuotaError[] = [];
  const settled = await Promise.allSettled(
    active.map((p) =>
      p === "pexels"
        ? pexels(query, type, perProvider, opts)
        : p === "pixabay"
          ? pixabay(query, type, perProvider, opts)
          : type === "image"
            ? searchWebImages(p, query, perProvider, opts)
            : Promise.resolve([] as Asset[]), // image-only providers
    ),
  );
  const lists = settled.map((s) => {
    if (s.status === "fulfilled") return s.value;
    if (s.reason instanceof QuotaError) blocked.push(s.reason);
    errors.push(String(s.reason?.message ?? s.reason));
    return [];
  });
  const results: Asset[] = [];
  const max = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < max; i++) for (const l of lists) if (l[i]) results.push(l[i]);
  return { results, errors, blocked };
}

/** Providers whose files live on arbitrary third-party hosts: downloaded through the SSRF-safe fetcher. */
const WEB_HOSTED = new Set<Asset["provider"]>(["openverse", "wikimedia", "brave"]);

/** Download a remote stock asset into the project folder and return a local copy. */
export async function downloadAsset(projectId: string, asset: Asset): Promise<Asset> {
  if (asset.provider === "upload" || asset.src.startsWith("/api/files/")) return asset;
  const remote = asset.remoteUrl || asset.src;
  await assertProjectExists(projectId);
  const dir = await ensureProjectSubdir(projectId, "assets");
  const safeId = asset.id.replace(/[^a-zA-Z0-9._-]/g, "_");

  if (WEB_HOSTED.has(asset.provider)) {
    const existing = (await fs.readdir(dir)).find((f) => f.startsWith(safeId + "."));
    let name = existing;
    if (!name) {
      const { buf, mime } = await fetchMedia(remote, await blockedDomains());
      const info = EXT[mime];
      if (!info || info.type !== "image") throw new Error(`${asset.id}: no es una imagen (${mime})`);
      await assertProjectExists(projectId); // the project may have been deleted during the download
      name = `${safeId}${info.ext}`;
      await fs.writeFile(path.join(dir, name), buf);
    }
    const src = fileUrl(projectId, `assets/${name}`);
    // The local copy is the most reliable thumbnail (third-party thumb URLs can change or expire).
    return { ...asset, src, thumb: src, remoteUrl: remote };
  }

  const ext = asset.type === "video" ? ".mp4" : (remote.match(/\.(jpe?g|png|webp)(\?|$)/i)?.[1]?.toLowerCase() ?? "jpg");
  const name = `${safeId}${ext.startsWith(".") ? ext : "." + ext}`;
  const dest = path.join(dir, name);
  try {
    await fs.access(dest);
  } catch {
    const r = await fetch(remote);
    if (!r.ok || !r.body) throw new Error(`download failed ${r.status} for ${asset.id}`);
    const buf = Buffer.from(await r.arrayBuffer());
    await assertProjectExists(projectId); // the project may have been deleted during the download
    await fs.writeFile(dest, buf);
  }
  // Providers round a clip's length to whole seconds: the real one decides the slow motion.
  const duration = asset.type === "video" ? await probeDuration(dest).catch(() => asset.duration) : asset.duration;
  return { ...asset, src: fileUrl(projectId, `assets/${name}`), remoteUrl: remote, ...(duration ? { duration } : {}) };
}

export function newUploadAssetId() {
  return newId("up");
}
