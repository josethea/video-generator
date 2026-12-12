import "server-only";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "./store";

/** Pixabay requires caching API results for 24 h; we do the same for Pexels to save quota. */
const TTL_MS = 24 * 60 * 60 * 1000;
const DIR = path.join(DATA_DIR, "cache", "stock");

function fileFor(key: string) {
  return path.join(DIR, crypto.createHash("sha1").update(key).digest("hex") + ".json");
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    const raw = JSON.parse(await fs.readFile(fileFor(key), "utf8")) as { at: number; data: T };
    if (Date.now() - raw.at > TTL_MS) return null;
    return raw.data;
  } catch {
    return null;
  }
}

export async function cacheSet<T>(key: string, data: T) {
  await fs.mkdir(DIR, { recursive: true });
  const f = fileFor(key);
  await fs.writeFile(f + ".tmp", JSON.stringify({ at: Date.now(), key, data }));
  await fs.rename(f + ".tmp", f);
  if (Math.random() < 0.05) void pruneCache();
}

/** Delete expired entries so the cache doesn't grow forever. */
export async function pruneCache() {
  try {
    const now = Date.now();
    for (const name of await fs.readdir(DIR)) {
      const f = path.join(DIR, name);
      const st = await fs.stat(f).catch(() => null);
      if (st && now - st.mtimeMs > TTL_MS) await fs.rm(f, { force: true });
    }
  } catch {}
}
