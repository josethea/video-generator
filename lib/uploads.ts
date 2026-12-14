import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { assertProjectExists, fileUrl, projectDir } from "./store";
import { newId } from "./scenes";

const ALLOWED: Record<string, string[]> = {
  audio: [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac", ".webm", ".mp4"],
  image: [".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".svg"],
  video: [".mp4", ".mov", ".webm", ".m4v"],
};

export function kindOf(file: File): "audio" | "image" | "video" | null {
  const ext = path.extname(file.name).toLowerCase();
  if (file.type.startsWith("image/") || ALLOWED.image.includes(ext)) return "image";
  if (file.type.startsWith("audio/")) return "audio";
  if (file.type.startsWith("video/") || ALLOWED.video.includes(ext)) return "video";
  if (ALLOWED.audio.includes(ext)) return "audio";
  return null;
}

/**
 * Create a subfolder of an EXISTING project without ever recreating the project folder
 * (so a write racing with a delete fails instead of leaving files behind).
 */
export async function ensureProjectSubdir(projectId: string, sub: string) {
  const dir = path.join(projectDir(projectId), sub);
  try {
    await fs.mkdir(dir); // not recursive: fails with ENOENT if the project folder is gone
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  return dir;
}

/**
 * Save an uploaded File under data/projects/<id>/<sub>/ and return its public URL.
 * `create` is only for the first upload of a new project (and the shared _brand folder).
 */
export async function saveUpload(projectId: string, sub: string, file: File, baseName?: string, create = false) {
  const ext = path.extname(file.name).toLowerCase().replace(/[^a-z0-9.]/g, "") || ".bin";
  const name = `${baseName ?? newId("f")}${ext}`;
  let dir: string;
  if (create || projectId === "_brand") {
    dir = path.join(projectDir(projectId), sub);
    await fs.mkdir(dir, { recursive: true });
  } else {
    await assertProjectExists(projectId);
    dir = await ensureProjectSubdir(projectId, sub);
  }
  await fs.writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()));
  return { url: fileUrl(projectId, `${sub}/${name}`), path: path.join(dir, name) };
}
