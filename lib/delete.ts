import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { cancelPipeline } from "./pipeline";
import { DATA_DIR, projectDir, removeProjectFolder } from "./store";

function alive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Kill a running render (spawned detached, so it leads its own process group with Chrome). */
async function stopRender(id: string) {
  let pid: number | undefined;
  try {
    pid = JSON.parse(await fs.readFile(path.join(projectDir(id), "render.json"), "utf8")).pid;
  } catch {
    return;
  }
  if (!pid || !alive(pid)) return;
  try {
    process.kill(-pid, "SIGTERM"); // whole group: node + headless browser + ffmpeg
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {}
  }
  for (let i = 0; i < 20 && alive(pid); i++) await new Promise((r) => setTimeout(r, 100));
  if (alive(pid)) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      try {
        process.kill(pid, "SIGKILL");
      } catch {}
    }
  }
}

/** Stop everything working on the project, then remove its folder. Returns the bytes freed. */
export async function deleteProject(id: string): Promise<number> {
  cancelPipeline(id);
  await stopRender(id);
  const freed = await removeProjectFolder(id);
  // A render killed mid-way leaves its temp output here.
  const tmp = path.join(DATA_DIR, ".renders", `${id}.mp4`);
  const tmpSize = (await fs.stat(tmp).catch(() => null))?.size ?? 0;
  await fs.rm(tmp, { force: true });
  // Parts kept to resume a failed render.
  const parts = path.join(DATA_DIR, ".renders", id);
  const partsSize = await dirSize(parts);
  await fs.rm(parts, { recursive: true, force: true });
  return freed + tmpSize + partsSize;
}

async function dirSize(d: string): Promise<number> {
  const entries = await fs.readdir(d, { withFileTypes: true }).catch(() => []);
  let n = 0;
  for (const e of entries) {
    const f = path.join(d, e.name);
    n += e.isDirectory() ? await dirSize(f) : ((await fs.stat(f).catch(() => null))?.size ?? 0);
  }
  return n;
}
