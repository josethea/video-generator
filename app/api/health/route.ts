import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import { bin, run } from "@/lib/run";
import { whisperModelPath } from "@/lib/whisper";
import { vadModelPath } from "@/lib/silences";
import { stockConfigured } from "@/lib/stock";

export const runtime = "nodejs";

async function has(cmd: string, args: string[]) {
  try {
    const r = await run(cmd, args, { timeoutMs: 15000 });
    return r.code === 0 || r.stdout.length > 0 || r.stderr.length > 0;
  } catch {
    return false;
  }
}

/** Which local tools and keys are available. Shown on the home page. */
export async function GET() {
  const [ffmpeg, whisper, model, vad, claude, codex] = await Promise.all([
    has(bin("ffmpeg"), ["-version"]),
    has(bin("whisper"), ["--help"]),
    fs.access(whisperModelPath()).then(
      () => true,
      () => false,
    ),
    fs.access(vadModelPath()).then(
      () => true,
      () => false,
    ),
    has(process.env.CLAUDE_CLI || "claude", ["--version"]),
    has(process.env.CODEX_CLI || "codex", ["--version"]),
  ]);
  return NextResponse.json({ ffmpeg, whisper, model, vad, claude, codex, ...stockConfigured() });
}
