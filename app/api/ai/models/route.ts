import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CLAUDE_MODELS, CODEX_EFFORTS, type ModelOption } from "@/lib/ai-models";

export const runtime = "nodejs";

type CachedModel = {
  slug?: string;
  display_name?: string;
  visibility?: string;
  default_reasoning_level?: string;
  supported_reasoning_levels?: { effort?: string }[];
};

/** Codex lists its models (for your account) in models_cache.json; we only read it. */
async function codexModels(): Promise<ModelOption[]> {
  const home = process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
  try {
    const d = JSON.parse(await fs.readFile(path.join(home, "models_cache.json"), "utf8")) as { models?: CachedModel[] };
    return (d.models ?? [])
      .filter((m) => m.slug && m.visibility === "list" && /^[a-z0-9][a-z0-9.\-]{0,63}$/.test(m.slug))
      .map((m) => ({
        id: m.slug!,
        label: m.display_name || m.slug!,
        efforts: (m.supported_reasoning_levels ?? [])
          .map((l) => l.effort ?? "")
          .filter((e) => CODEX_EFFORTS.includes(e)),
      }));
  } catch {
    return [];
  }
}

export async function GET() {
  return NextResponse.json({ claude: CLAUDE_MODELS, codex: await codexModels() });
}
