import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { projectDir } from "./store";
import type { RenderState } from "./types";

export function pidAlive(pid?: number) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export const RENDER_ACTIVE: RenderState["status"][] = ["queued", "bundling", "rendering"];

/** render.json of a project (written by scripts/render.mjs). A dead render process reads as an error. */
export async function readRenderState(id: string): Promise<RenderState & { pid?: number }> {
  let s: RenderState & { pid?: number };
  try {
    s = JSON.parse(await fs.readFile(path.join(projectDir(id), "render.json"), "utf8"));
  } catch {
    return { status: "idle", progress: 0 };
  }
  if (RENDER_ACTIVE.includes(s.status) && !pidAlive(s.pid)) {
    // Freshly requested renders get a few seconds before the pid is written.
    const age = s.updatedAt ? Date.now() - Date.parse(s.updatedAt) : Infinity;
    if (s.pid || age > 15_000) return { status: "error", progress: 0, error: "El proceso de render terminó inesperadamente." };
  }
  return s;
}
