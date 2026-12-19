import { NextResponse } from "next/server";
import { readProject } from "@/lib/store";
import { kindOf, saveUpload } from "@/lib/uploads";
import { newId } from "@/lib/scenes";
import { probeDuration } from "@/lib/whisper";
import type { Asset } from "@/lib/types";

export const runtime = "nodejs";

/** Upload an own image/video for a scene, a music track, or a logo. Form: file, purpose=asset|music|logo */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id !== "_brand" && !(await readProject(id))) return NextResponse.json({ error: "not found" }, { status: 404 });
  const form = await req.formData();
  const file = form.get("file");
  const purpose = String(form.get("purpose") || "asset");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "missing file" }, { status: 400 });
  const kind = kindOf(file);

  if (purpose === "music") {
    if (kind !== "audio") return NextResponse.json({ error: "La música debe ser un archivo de audio." }, { status: 400 });
    const saved = await saveUpload(id, "media", file, newId("music"));
    const duration = await probeDuration(saved.path).catch(() => 0);
    return NextResponse.json({ url: saved.url, name: file.name, duration });
  }
  if (purpose === "logo") {
    if (kind !== "image") return NextResponse.json({ error: "El logo debe ser una imagen." }, { status: 400 });
    const saved = await saveUpload(id, "brand", file, newId("logo"));
    return NextResponse.json({ url: saved.url });
  }
  if (kind !== "image" && kind !== "video") {
    return NextResponse.json({ error: "Sube una imagen o un video." }, { status: 400 });
  }
  const saved = await saveUpload(id, "assets", file);
  const asset: Asset = {
    id: newId("up"),
    provider: "upload",
    type: kind,
    src: saved.url,
    thumb: kind === "image" ? saved.url : "",
    credit: file.name,
  };
  if (kind === "video") {
    const duration = await probeDuration(saved.path).catch(() => 0);
    if (duration) asset.duration = duration;
  }
  return NextResponse.json({ asset });
}
