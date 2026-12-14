import { NextResponse } from "next/server";
import { readProject, updateProject } from "@/lib/store";
import { deleteProject } from "@/lib/delete";
import { resumeStalePipelines } from "@/lib/pipeline";
import { normalizeScenes } from "@/lib/scenes";
import { HIGHLIGHT_KINDS, HIGHLIGHT_POSITIONS, musicTracks, type Highlight, type Music, type Project } from "@/lib/types";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  void resumeStalePipelines();
  const p = await readProject(id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(p);
}

/** Save editor changes. Only editable fields are accepted; pipeline state stays server-owned. */
export async function PUT(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as Partial<Project> | null;
  if (!body) return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  try {
    const p = await updateProject(id, (p) => {
      if (typeof body.name === "string") p.name = body.name.slice(0, 120);
      if (Array.isArray(body.words)) p.words = body.words;
      if (Array.isArray(body.scenes)) p.scenes = normalizeScenes(body.scenes, p.audio.duration, p.words);
      if (body.subtitles) p.subtitles = { ...p.subtitles, ...body.subtitles };
      if (body.brand) p.brand = { ...p.brand, ...body.brand };
      if (body.music) p.music = cleanMusic({ ...p.music, ...body.music }, id);
      if (Array.isArray(body.highlights)) p.highlights = cleanHighlights(body.highlights, p.audio.duration);
      if (body.look) p.look = { ...p.look, ...body.look, palette: { ...p.look.palette, ...(body.look.palette ?? {}) } };
    });
    return NextResponse.json({ updatedAt: p.updatedAt });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 410 });
  }
}

/** Keep only well-formed highlights inside the audio; the editor owns their content. */
function cleanHighlights(list: unknown[], duration: number): Highlight[] {
  const out: Highlight[] = [];
  for (const raw of list) {
    const h = raw as Highlight;
    if (!h || typeof h.id !== "string" || !HIGHLIGHT_KINDS.includes(h.kind) || typeof h.text !== "string") continue;
    const start = Math.max(0, Number(h.start) || 0);
    const end = Math.min(duration || Infinity, Number(h.end) || 0);
    if (!(end > start)) continue;
    out.push({ ...h, start, end, position: h.position in HIGHLIGHT_POSITIONS ? h.position : "center" });
  }
  return out.sort((a, b) => a.start - b.start);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  try {
    const freedBytes = await deleteProject(id);
    return NextResponse.json({ ok: true, freedBytes });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}

/** Music from the editor: only this project's own audio files, at most 30 tracks, sane volumes. */
function cleanMusic(m: Music, id: string): Music {
  const own = `/api/files/${id}/`;
  const tracks = musicTracks(m)
    .filter((t) => t.src.startsWith(own) && !t.src.includes(".."))
    .slice(0, 30)
    .map((t) => ({ src: t.src, name: typeof t.name === "string" ? t.name.slice(0, 200) : undefined, duration: Number(t.duration) > 0 ? Number(t.duration) : 0 }));
  const vol = (v: unknown, d: number) => (typeof v === "number" && v >= 0 && v <= 1 ? v : d);
  return { tracks, volume: vol(m.volume, 0.25), duckVolume: vol(m.duckVolume, 0.08) };
}
