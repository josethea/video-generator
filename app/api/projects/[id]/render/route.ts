import { NextResponse } from "next/server";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { projectDir, readProject } from "@/lib/store";
import { RENDER_ACTIVE, readRenderState } from "@/lib/render-state";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await readRenderState(id);
  delete s.pid;
  return NextResponse.json(s);
}

/**
 * Start a render in its own detached process (scripts/render.mjs), so it keeps going while the user
 * creates or edits other videos. Renders take turns: the script waits for data/.render-lock ("queued").
 */
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const p = await readProject(id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (p.status !== "ready") return NextResponse.json({ error: "El proyecto todavía se está procesando." }, { status: 409 });
  const s = await readRenderState(id);
  if (RENDER_ACTIVE.includes(s.status)) return NextResponse.json({ error: "Ya hay un render en curso." }, { status: 409 });
  // The renderer's headless browser fetches media from this server.
  const origin = process.env.MYTAKE_BASE_URL || new URL(req.url).origin;
  const write = (extra: object) =>
    fs.writeFile(path.join(projectDir(id), "render.json"), JSON.stringify({ status: "queued", progress: 0, ...extra, updatedAt: new Date().toISOString() }));
  await write({});
  const child = spawn(process.execPath, [path.join(process.cwd(), "scripts", "render.mjs"), id, origin], {
    cwd: process.cwd(),
    detached: true,
    stdio: ["ignore", "ignore", "inherit"],
  });
  child.unref();
  await write({ pid: child.pid });
  return NextResponse.json({ ok: true });
}
