import "server-only";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { run } from "./run";
import { choiceLabel, cleanChoice, type AIChoice } from "./ai-models";
import type { SceneAI } from "./types";

type RunOpts = { model?: string; effort?: string };

/** Pull the first JSON object or array out of an AI answer (tolerates prose and code fences). */
export function extractJson(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/g, "");
  const firstObj = cleaned.indexOf("{");
  const firstArr = cleaned.indexOf("[");
  const useArr = firstArr >= 0 && (firstObj < 0 || firstArr < firstObj);
  const start = useArr ? firstArr : firstObj;
  const end = cleaned.lastIndexOf(useArr ? "]" : "}");
  if (start < 0 || end <= start) throw new Error("no JSON in AI answer");
  return JSON.parse(cleaned.slice(start, end + 1));
}

export async function askClaude(prompt: string, signal?: AbortSignal, timeoutMs = 10 * 60 * 1000, o: RunOpts = {}): Promise<string> {
  const cli = process.env.CLAUDE_CLI || "claude";
  // Runs with the user's logged-in Claude subscription; no tools, from a neutral folder.
  const args = ["-p", "--output-format", "json", "--tools", ""];
  if (o.model) args.push("--model", o.model);
  if (o.effort) args.push("--effort", o.effort);
  const r = await run(cli, args, {
    cwd: os.tmpdir(),
    input: prompt,
    timeoutMs,
    signal,
  });
  if (r.code !== 0) throw new Error(`claude exited ${r.code}: ${(r.stderr || r.stdout).slice(-500)}`);
  const parsed = JSON.parse(r.stdout) as { result?: string; is_error?: boolean };
  if (parsed.is_error || !parsed.result) throw new Error(`claude error: ${r.stdout.slice(0, 500)}`);
  return parsed.result;
}

export async function askCodex(prompt: string, signal?: AbortSignal, timeoutMs = 10 * 60 * 1000, o: RunOpts = {}): Promise<string> {
  const cli = process.env.CODEX_CLI || "codex";
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mytake-codex-"));
  const out = path.join(dir, "answer.txt");
  try {
    const r = await run(
      cli,
      [
        "exec",
        "--skip-git-repo-check",
        "--ephemeral",
        "-s",
        "read-only",
        ...(o.model ? ["-m", o.model] : []),
        ...(o.effort ? ["-c", `model_reasoning_effort="${o.effort}"`] : []),
        "-o",
        out,
        "-",
      ],
      { cwd: dir, input: prompt, timeoutMs, signal },
    );
    if (r.code !== 0) throw new Error(`codex exited ${r.code}: ${r.stderr.slice(-500)}`);
    return await fs.readFile(out, "utf8");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

/**
 * Ask the chosen CLI with its model/effort (then the other CLI with its defaults), 2 attempts each. `parse` receives the JSON extracted
 * from the answer and must throw if it is not usable. Returns null when no AI answered usably.
 */
export async function askAI<T>(opts: {
  prompt: string;
  /** Engine only (old callers) or engine + model + effort. */
  preferred: SceneAI | AIChoice;
  parse: (json: unknown) => T;
  log?: (msg: string, engine: string, attempt: number) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
  attempts?: number;
}): Promise<{ value: T; engine: "claude" | "codex"; label: string } | null> {
  const { prompt, parse, log, signal, timeoutMs, attempts = 2 } = opts;
  const choice = cleanChoice(typeof opts.preferred === "string" ? { engine: opts.preferred } : opts.preferred);
  const preferred = choice.engine;
  if (preferred === "none") return null;
  const order: ("claude" | "codex")[] = preferred === "codex" ? ["codex", "claude"] : ["claude", "codex"];
  for (const engine of order) {
    // The chosen model/effort only apply to the chosen engine; the fallback engine uses its defaults.
    const o: RunOpts = engine === preferred ? { model: choice.model, effort: choice.effort } : {};
    const label = choiceLabel(engine, engine === preferred ? choice : undefined);
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const t0 = Date.now();
      try {
        log?.(`Consultando a ${label} (intento ${attempt})…`, label, attempt);
        const text = engine === "claude" ? await askClaude(prompt, signal, timeoutMs, o) : await askCodex(prompt, signal, timeoutMs, o);
        return { value: parse(extractJson(text)), engine, label };
      } catch (e) {
        if (signal?.aborted) throw e;
        const secs = Math.round((Date.now() - t0) / 1000);
        console.warn(`[ai-cli] ${label} attempt ${attempt} failed after ${secs}s:`, (e as Error).message);
        if ((e as NodeJS.ErrnoException).code === "ENOENT") break; // CLI not installed
        // A timeout means the request is too slow for this model: the same request would time out
        // again, so go straight to the other engine instead of waiting once more.
        if (/timed out/i.test((e as Error).message)) break;
      }
    }
  }
  return null;
}
