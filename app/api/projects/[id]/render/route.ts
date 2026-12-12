import { NextResponse } from "next/server";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { projectDir, readProject } from "@/lib/store";
import type { RenderState } from "@/lib/types";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

async function readState(id: string): Promise<RenderState & { pid?: number }> {
  try {
    return JSON.parse(await fs.readFile(path.join(projectDir(id), "render.json"), "utf8"));
  } catch {
    return { status: "idle", progress: 0 };
  }
}

function alive(pid?: number) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const s = await readState(id);
  if ((s.status === "bundling" || s.status === "rendering") && !alive(s.pid)) {
    return NextResponse.json({ status: "error", progress: 0, error: "El proceso de render terminó inesperadamente." });
  }
  return NextResponse.json(s);
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const p = await readProject(id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (p.status !== "ready") return NextResponse.json({ error: "El proyecto todavía se está procesando." }, { status: 409 });
  const s = await readState(id);
  if ((s.status === "bundling" || s.status === "rendering") && alive(s.pid)) {
    return NextResponse.json({ error: "Ya hay un render en curso." }, { status: 409 });
  }
  // The renderer's headless browser fetches media from this server.
  const origin = process.env.MYTAKE_BASE_URL || new URL(req.url).origin;
  await fs.writeFile(
    path.join(projectDir(id), "render.json"),
    JSON.stringify({ status: "bundling", progress: 0, updatedAt: new Date().toISOString() }),
  );
  const child = spawn(process.execPath, [path.join(process.cwd(), "scripts", "render.mjs"), id, origin], {
    cwd: process.cwd(),
    detached: true,
    stdio: ["ignore", "ignore", "inherit"],
  });
  child.unref();
  await fs.writeFile(
    path.join(projectDir(id), "render.json"),
    JSON.stringify({ status: "bundling", progress: 0, pid: child.pid, updatedAt: new Date().toISOString() }),
  );
  return NextResponse.json({ ok: true });
}
