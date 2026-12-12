import { NextResponse } from "next/server";
import { cleanChoice } from "@/lib/ai-models";
import { dirSize, listProjects, projectDir, readBrandPreset, saveProject } from "@/lib/store";
import { saveUpload, kindOf } from "@/lib/uploads";
import { startPipeline } from "@/lib/pipeline";
import { newId } from "@/lib/scenes";
import { readChannel } from "@/lib/channels";
import {
  DEFAULT_BRAND,
  DEFAULT_MUSIC,
  DEFAULT_PRESET,
  type Brand,
  type Channel,
  type Project,
  type SceneAI,
  type SubtitlePreset,
} from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  const projects = await listProjects();
  const sizes = await Promise.all(projects.map((p) => dirSize(projectDir(p.id))));
  return NextResponse.json(
    projects.map((p, i) => ({
      sizeBytes: sizes[i],
      id: p.id,
      name: p.name,
      channelId: p.channelId,
      createdAt: p.createdAt,
      status: p.status,
      statusMessage: p.statusMessage,
      duration: p.audio.duration,
      scenes: p.scenes.length,
      thumb: p.scenes.find((s) => s.asset)?.asset?.thumb,
      rendered: p.render.status === "done",
    })),
  );
}

export async function POST(req: Request) {
  const form = await req.formData();
  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size === 0) {
    return NextResponse.json({ error: "Sube un archivo de audio con la narración." }, { status: 400 });
  }
  const kind = kindOf(audio);
  if (kind !== "audio" && kind !== "video") {
    return NextResponse.json({ error: "El archivo no parece de audio." }, { status: 400 });
  }
  // Optional channel: its preset drives transitions, rótulos, look and subtitles.
  const channelIdRaw = String(form.get("channelId") || "").trim();
  let channel: Channel | null = null;
  if (channelIdRaw) {
    channel = await readChannel(channelIdRaw);
    if (!channel) return NextResponse.json({ error: "El canal elegido no existe." }, { status: 400 });
  }
  const id = newId("p");
  const name = String(form.get("name") || audio.name.replace(/\.[^.]+$/, "") || "Proyecto sin título").slice(0, 120);
  const language = String(form.get("language") || "es");
  const ai = cleanChoice({ engine: form.get("sceneAI"), model: form.get("aiModel"), effort: form.get("aiEffort") });
  const sceneAI: SceneAI = ai.engine;
  const subtitlePresetRaw = form.get("subtitlePreset");
  const subtitlePreset = (["karaoke", "word", "block", "none"].includes(String(subtitlePresetRaw)) ? subtitlePresetRaw : null) as SubtitlePreset | null;
  const savedAudio = await saveUpload(id, "media", audio, "narration", true);
  const music = form.get("music");
  const savedMusic = music instanceof File && music.size > 0 ? await saveUpload(id, "media", music, "music", true) : null;

  const preset = structuredClone(channel ? channel.preset : DEFAULT_PRESET);
  const subtitles = { ...preset.subtitles, preset: subtitlePreset ?? (channel ? preset.subtitles.preset : "karaoke") };
  preset.subtitles = subtitles;
  // The channel carries its own identity (logo, accent); videos without channel use the global brand.
  const brand: Brand = channel ? { ...DEFAULT_BRAND, ...channel.brand } : await readBrandPreset();

  const now = new Date().toISOString();
  const project: Project = {
    id,
    name,
    createdAt: now,
    updatedAt: now,
    status: "uploaded",
    statusMessage: "En cola…",
    language,
    sceneAI,
    ...(ai.model ? { aiModel: ai.model } : {}),
    ...(ai.effort ? { aiEffort: ai.effort } : {}),
    ...(channel ? { channelId: channel.id } : {}),
    preset,
    look: structuredClone(preset.look),
    highlights: [],
    audio: { src: savedAudio.url, duration: 0 },
    words: [],
    scenes: [],
    subtitles: { ...subtitles },
    brand,
    music: savedMusic ? { ...DEFAULT_MUSIC, src: savedMusic.url, name: (music as File).name } : { ...DEFAULT_MUSIC },
    render: { status: "idle", progress: 0 },
  };
  await saveProject(project);
  startPipeline(id);
  return NextResponse.json({ id });
}

