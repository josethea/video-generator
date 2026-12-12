import { NextResponse } from "next/server";
import { suggestChannelCategories } from "@/lib/channel-ai";
import { presetFor } from "@/lib/channel-presets";
import { cleanChoice } from "@/lib/ai-models";

export const runtime = "nodejs";
export const maxDuration = 600;

/** AI suggestion of the channel type (3 options) plus the preset proposed for each one. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 80) : "";
  const description = typeof body?.description === "string" ? body.description.trim().slice(0, 1000) : "";
  if (!name && !description) return NextResponse.json({ error: "Escribe el nombre o de qué trata el canal." }, { status: 400 });
  const choice = cleanChoice({ engine: body?.engine, model: body?.model, effort: body?.effort });
  const r = await suggestChannelCategories(name, description, choice, req.signal);
  return NextResponse.json({
    engine: r.engine,
    label: r.label,
    styleNotes: r.styleNotes,
    suggestions: r.suggestions.map((s) => {
      const preset = presetFor(s.category);
      // The AI's notes are specific to this channel: prefer them over the generic ones of the type.
      if (r.styleNotes) preset.styleNotes = r.styleNotes;
      return { ...s, preset };
    }),
  });
}
