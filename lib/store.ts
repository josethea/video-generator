import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import type { Brand, Project } from "./types";
import { DEFAULT_BRAND, normalizeProject } from "./types";

export const DATA_DIR = path.resolve(process.env.MYTAKE_DATA_DIR || path.join(process.cwd(), "data"));
export const PROJECTS_DIR = path.join(DATA_DIR, "projects");

export function projectDir(id: string) {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error("invalid project id");
  return path.join(PROJECTS_DIR, id);
}

/** Public URL for a file inside a project's folder. */
export function fileUrl(id: string, rel: string) {
  return `/api/files/${id}/${rel.split(path.sep).map(encodeURIComponent).join("/")}`;
}

/** Resolve a /api/files/... URL back to a path on disk (or null). */
export function urlToPath(url: string | undefined): string | null {
  if (!url) return null;
  const m = url.match(/^\/api\/files\/([^/]+)\/(.+)$/);
  if (!m) return null;
  const dir = projectDir(m[1]);
  const p = path.resolve(dir, ...m[2].split("/").map(decodeURIComponent));
  if (!p.startsWith(dir + path.sep)) return null;
  return p;
}

// Serialize writes per project so the pipeline and the editor don't clobber each other.
// Kept on globalThis so Next dev hot reloads share one registry.
const g = globalThis as unknown as { __mytakeLocks?: Map<string, Promise<unknown>>; __mytakeDeleted?: Set<string> };
const locks = (g.__mytakeLocks ??= new Map<string, Promise<unknown>>());
/** Projects being/already deleted: writes to them must fail instead of recreating the folder. */
const deleted = (g.__mytakeDeleted ??= new Set<string>());

export class ProjectGoneError extends Error {
  constructor(id: string) {
    super(`project ${id} was deleted`);
    this.name = "ProjectGoneError";
  }
}

export function isDeleted(id: string) {
  return deleted.has(id);
}

/** Throws if the project was deleted or its folder is gone (never recreate it). */
export async function assertProjectExists(id: string) {
  if (deleted.has(id)) throw new ProjectGoneError(id);
  try {
    await fs.access(path.join(projectDir(id), "project.json"));
  } catch {
    throw new ProjectGoneError(id);
  }
}

export function withLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(id) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(id, next.catch(() => {}));
  return next;
}

export async function readProject(id: string): Promise<Project | null> {
  try {
    const raw = await fs.readFile(path.join(projectDir(id), "project.json"), "utf8");
    return normalizeProject(JSON.parse(raw) as Project);
  } catch {
    return null;
  }
}

async function writeRaw(p: Project, create = false) {
  if (deleted.has(p.id)) throw new ProjectGoneError(p.id);
  const dir = projectDir(p.id);
  if (create) await fs.mkdir(dir, { recursive: true });
  else await assertProjectExists(p.id);
  const tmp = path.join(dir, `project.json.${process.pid}.${Date.now()}.tmp`);
  await fs.writeFile(tmp, JSON.stringify(p, null, 2));
  await fs.rename(tmp, path.join(dir, "project.json"));
}

/** Create a new project (the only write allowed to create its folder). */
export function saveProject(p: Project) {
  return withLock(p.id, async () => {
    p.updatedAt = new Date().toISOString();
    await writeRaw(p, true);
    return p;
  });
}

/** Read-modify-write under the project lock. */
export function updateProject(id: string, fn: (p: Project) => Project | void) {
  return withLock(id, async () => {
    const p = await readProject(id);
    if (!p || deleted.has(id)) throw new ProjectGoneError(id);
    const out = fn(p) ?? p;
    out.updatedAt = new Date().toISOString();
    await writeRaw(out);
    return out;
  });
}

export async function listProjects(): Promise<Project[]> {
  await fs.mkdir(PROJECTS_DIR, { recursive: true });
  const ids = (await fs.readdir(PROJECTS_DIR)).filter((id) => !deleted.has(id));
  const all = await Promise.all(ids.map((id) => readProject(id)));
  return all
    .filter((p): p is Project => !!p)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Total bytes of a folder (recursive). */
export async function dirSize(dir: string): Promise<number> {
  let entries: import("node:fs").Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  const sizes = await Promise.all(
    entries.map(async (e) => {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) return dirSize(p);
      if (e.isFile()) return (await fs.stat(p).catch(() => ({ size: 0 }))).size;
      return 0;
    }),
  );
  return sizes.reduce((a, b) => a + b, 0);
}

/**
 * Mark the project as deleted (blocking further writes) and remove its folder.
 * Callers must stop the pipeline/render first; see lib/delete.ts.
 */
export async function removeProjectFolder(id: string): Promise<number> {
  const dir = projectDir(id);
  deleted.add(id);
  return withLock(id, async () => {
    const size = await dirSize(dir);
    // A dying child process may still be writing for a moment: retry a few times.
    for (let i = 0; i < 5; i++) {
      await fs.rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      const still = await fs.access(dir).then(
        () => true,
        () => false,
      );
      if (!still) return size;
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error(`No se pudo borrar la carpeta ${dir}`);
  });
}

const BRAND_FILE = () => path.join(DATA_DIR, "brand.json");

export async function readBrandPreset(): Promise<Brand> {
  try {
    return { ...DEFAULT_BRAND, ...JSON.parse(await fs.readFile(BRAND_FILE(), "utf8")) };
  } catch {
    return DEFAULT_BRAND;
  }
}

export async function saveBrandPreset(b: Brand) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(BRAND_FILE(), JSON.stringify(b, null, 2));
}
