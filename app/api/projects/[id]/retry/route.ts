import { NextResponse } from "next/server";
import { updateProject } from "@/lib/store";
import { startPipeline } from "@/lib/pipeline";
import { cleanChoice } from "@/lib/ai-models";

export const runtime = "nodejs";

/**
 * Re-run the pipeline. Body: { from?: "transcribe" | "scenes" | "stock", sceneAI?, aiModel?, aiEffort? }.
 * When sceneAI is sent, model/effort are replaced too (empty = the CLI's default).
 * Steps before `from` are kept; later steps are redone.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { from?: string; sceneAI?: unknown; aiModel?: unknown; aiEffort?: unknown };
  await updateProject(id, (p) => {
    if (body.sceneAI) {
      const c = cleanChoice({ engine: body.sceneAI, model: body.aiModel, effort: body.aiEffort });
      p.sceneAI = c.engine;
      p.aiModel = c.model;
      p.aiEffort = c.effort;
    }
    if (body.from === "transcribe") {
      p.words = [];
      p.scenes = [];
      p.highlights = []; // recomputed with the new scenes
    } else if (body.from === "scenes") {
      p.scenes = [];
      p.highlights = []; // recomputed in the same AI step as the scenes
    } else if (body.from === "stock") {
      // Highlights are kept: they depend on the narration, not on the stock.
      p.scenes = p.scenes.map((s) => ({ ...s, asset: undefined, alternatives: [], pendingGoogle: undefined }));
    }
    p.status = "uploaded";
    p.statusMessage = "En cola…";
    p.error = undefined;
  });
  startPipeline(id);
  return NextResponse.json({ ok: true });
}
