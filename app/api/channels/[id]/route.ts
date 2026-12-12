import { NextResponse } from "next/server";
import { deleteChannel, isChannelId, parseBrand, readChannel, saveChannel } from "@/lib/channels";
import { isCategory, parseChannelPreset } from "@/lib/channel-presets";
import { listProjects } from "@/lib/store";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const c = await readChannel(id);
  if (!c) return NextResponse.json({ error: "Canal no encontrado." }, { status: 404 });
  const videoCount = (await listProjects()).filter((p) => p.channelId === id).length;
  return NextResponse.json({ ...c, videoCount });
}

/** Partial update: name, description, category, preset, brand. Existing videos keep their snapshot. */
export async function PUT(req: Request, { params }: Ctx) {
  const { id } = await params;
  const c = await readChannel(id);
  if (!c) return NextResponse.json({ error: "Canal no encontrado." }, { status: 404 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  if ("name" in body) {
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
    if (!name) return NextResponse.json({ error: "El canal necesita un nombre." }, { status: 400 });
    c.name = name;
  }
  if (typeof body.description === "string") c.description = body.description.trim().slice(0, 1000);
  if ("category" in body) {
    if (!isCategory(body.category)) return NextResponse.json({ error: "Tipo de canal no válido." }, { status: 400 });
    c.category = body.category;
  }
  if ("preset" in body) c.preset = parseChannelPreset(body.preset, c.preset);
  if ("brand" in body) c.brand = parseBrand(body.brand, c.brand);
  await saveChannel(c);
  return NextResponse.json(c);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!isChannelId(id) || !(await readChannel(id))) return NextResponse.json({ error: "Canal no encontrado." }, { status: 404 });
  const detached = await deleteChannel(id);
  return NextResponse.json({ ok: true, detachedVideos: detached });
}
