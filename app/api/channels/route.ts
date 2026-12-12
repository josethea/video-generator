import { NextResponse } from "next/server";
import { listChannels, newChannelId, parseBrand, saveChannel } from "@/lib/channels";
import { isCategory, parseChannelPreset, presetFor } from "@/lib/channel-presets";
import { listProjects, readBrandPreset } from "@/lib/store";
import type { Channel } from "@/lib/types";

export const runtime = "nodejs";

/** Channels with how many videos each one has. */
export async function GET() {
  const [channels, projects] = await Promise.all([listChannels(), listProjects()]);
  const counts = new Map<string, number>();
  for (const p of projects) if (p.channelId) counts.set(p.channelId, (counts.get(p.channelId) ?? 0) + 1);
  return NextResponse.json(channels.map((c) => ({ ...c, videoCount: counts.get(c.id) ?? 0 })));
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  if (!name) return NextResponse.json({ error: "El canal necesita un nombre." }, { status: 400 });
  if (!isCategory(body.category)) return NextResponse.json({ error: "Tipo de canal no válido." }, { status: 400 });
  const description = typeof body.description === "string" ? body.description.trim().slice(0, 1000) : "";
  const category = body.category;
  const now = new Date().toISOString();
  const channel: Channel = {
    id: newChannelId(),
    name,
    description,
    category,
    preset: parseChannelPreset(body.preset, presetFor(category)),
    brand: parseBrand(body.brand, await readBrandPreset()),
    createdAt: now,
    updatedAt: now,
  };
  await saveChannel(channel);
  return NextResponse.json(channel);
}
