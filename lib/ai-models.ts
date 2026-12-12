// Engine + model + effort the user picks for every AI task. Pure module: client and server use it.
import type { SceneAI } from "./types";

export type AIChoice = { engine: SceneAI; model?: string; effort?: string };

export type ModelOption = { id: string; label: string; efforts: string[] };

export const CLAUDE_EFFORTS = ["low", "medium", "high", "xhigh", "max"];

/** Aliases `claude --model` accepts; "" = the model of your Claude Code session. */
export const CLAUDE_MODELS: ModelOption[] = [
  { id: "fable", label: "Fable (el más capaz)", efforts: CLAUDE_EFFORTS },
  { id: "opus", label: "Opus", efforts: CLAUDE_EFFORTS },
  { id: "sonnet", label: "Sonnet", efforts: CLAUDE_EFFORTS },
  { id: "haiku", label: "Haiku (el más rápido)", efforts: CLAUDE_EFFORTS },
];

export const EFFORT_LABELS: Record<string, string> = {
  minimal: "Mínimo",
  low: "Bajo",
  medium: "Medio",
  high: "Alto",
  xhigh: "Muy alto",
  max: "Máximo",
};

/** Codex efforts we allow ("ultra" delegates tasks to other agents: not for a one-shot JSON answer). */
export const CODEX_EFFORTS = ["minimal", "low", "medium", "high", "xhigh", "max"];

const SAFE = /^[a-z0-9][a-z0-9.\-]{0,63}$/;

/** Keep only values safe to pass to a CLI; unknown efforts and odd model names are dropped. */
export function cleanChoice(raw: unknown): AIChoice {
  const r = (raw ?? {}) as Record<string, unknown>;
  const engine = (["claude", "codex", "none"].includes(String(r.engine)) ? r.engine : "claude") as SceneAI;
  if (engine === "none") return { engine };
  const model = typeof r.model === "string" && SAFE.test(r.model) ? r.model : undefined;
  const efforts = engine === "claude" ? CLAUDE_EFFORTS : CODEX_EFFORTS;
  const effort = typeof r.effort === "string" && efforts.includes(r.effort) ? r.effort : undefined;
  return { engine, ...(model ? { model } : {}), ...(effort ? { effort } : {}) };
}

/** "claude · opus · high" for status lines. */
export function choiceLabel(engine: string, c?: AIChoice) {
  if (!c || c.engine !== engine) return engine;
  return [engine, c.model, c.effort].filter(Boolean).join(" · ");
}
