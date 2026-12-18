import path from "node:path";
import fs from "node:fs/promises";
import { NextResponse } from "next/server";
import { cleanChoice } from "@/lib/ai-models";
import { dirSize, listProjects, projectDir, readBrandPreset, saveProject } from "@/lib/store";
import { saveUpload, kindOf } from "@/lib/uploads";
import { probeDuration } from "@/lib/whisper";
import { resumeStalePipelines, startPipeline } from "@/lib/pipeline";
import { readRenderState } from "@/lib/render-state";
import { newId } from "@/lib/scenes";
import { missingMediaScenes, pendingGoogleScenes } from "@/lib/google-batch";
import { readChannel } from "@/lib/channels";
import {
  DEFAULT_BRAND,
  DEFAULT_MUSIC,
  DEFAULT_PRESET,
  type Brand,
  type Channel,
  type MusicTrack,
  type Project,
  type SceneAI,
  type SubtitlePreset,
} from "@/lib/types";

export const runtime = "nodejs";

/** Pipeline steps shown as "Paso n de 3" on the home page. */
const STEP: Record<string, number> = { uploaded: 0, transcribing: 1, scening: 2, stock: 3 };

export async function GET() {
  void resumeStalePipelines();
  const projects = await listProjects();
  const [sizes, renders] = await Promise.all([
    Promise.all(projects.map((p) => dirSize(projectDir(p.id)))),
    Promise.all(projects.map((p) => readRenderState(p.id))),
  ]);
  return NextResponse.json(
    projects.map((p, i) => {
      const { status, progress, output, error } = renders[i];
      const render = { status, progress, output, error };
      return {
        sizeBytes: sizes[i],
        id: p.id,
        name: p.name,
        channelId: p.channelId,
        createdAt: p.createdAt,
        status: p.status,
        statusMessage: p.statusMessage,
        error: p.status === "error" ? p.error : undefined,
        step: STEP[p.status],
        steps: 3,
        duration: p.audio.duration,
        scenes: p.scenes.length,
        pendingGoogle: pendingGoogleScenes(p.scenes).length,
        // Only once the stock step is over: while it runs, empty scenes are still being filled.
        missingMedia: p.status === "ready" ? missingMediaScenes(p.scenes).length : 0,
        thumb: p.scenes.find((s) => s.asset)?.asset?.thumb,
        render,
        rendered: render.status === "done",
      };
    }),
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
  // Optional narration text: corrects the subtitles and highlights (see lib/script-align.ts).
  const script = String(form.get("script") ?? "")
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 200_000);
  if (script) await fs.writeFile(path.join(projectDir(id), "media", "script.txt"), script);
  // Background music: any number of tracks, kept in the order chosen (played 1 → 2 → … and repeated).
  const tracks: MusicTrack[] = [];
  const musicFiles = form.getAll("music").filter((m): m is File => m instanceof File && m.size > 0).slice(0, 30);
  for (const [i, m] of musicFiles.entries()) {
    if (kindOf(m) !== "audio") return NextResponse.json({ error: `«${m.name}» no parece un archivo de audio.` }, { status: 400 });
    const saved = await saveUpload(id, "media", m, `music-${i + 1}`, true);
    const duration = await probeDuration(saved.path).catch(() => 0);
    tracks.push({ src: saved.url, name: m.name, duration });
  }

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
    ...(script ? { script } : {}),
    words: [],
    scenes: [],
    subtitles: { ...subtitles },
    brand,
    music: { ...DEFAULT_MUSIC, tracks },
    render: { status: "idle", progress: 0 },
  };
  await saveProject(project);
  startPipeline(id);
  return NextResponse.json({ id });
}

