import "server-only";
import { z } from "zod";
import { askAI } from "./ai-cli";
import { CATEGORY_IDS, CHANNEL_CATEGORIES, heuristicCategories, isCategory } from "./channel-presets";
import type { AIChoice } from "./ai-models";
import type { ChannelCategory, SceneAI } from "./types";

export type CategorySuggestion = { category: ChannelCategory; reason: string };
export type SuggestResult = {
  suggestions: CategorySuggestion[];
  styleNotes: string;
  /** "claude" | "codex" when an AI answered, "heuristic" otherwise. */
  engine: "claude" | "codex" | "heuristic";
  /** "claude · opus · high" */
  label?: string;
};

const Answer = z.object({
  suggestions: z
    .array(z.object({ category: z.string(), reason: z.string().default("") }))
    .min(1),
  styleNotes: z.string().optional().default(""),
});

function buildPrompt(name: string, description: string) {
  const cats = CATEGORY_IDS.map((id) => `- ${id}: ${CHANNEL_CATEGORIES[id].label} — ${CHANNEL_CATEGORIES[id].description}`).join("\n");
  return `Eres un experto en canales de YouTube "faceless" (narración + imágenes de stock).
Un usuario va a crear un canal. Clasifícalo en los TRES tipos más adecuados de la lista, del más al menos adecuado.

Nombre del canal: ${JSON.stringify(name)}
De qué trata: ${JSON.stringify(description || "(sin descripción)")}

Tipos disponibles (usa EXACTAMENTE el id de la izquierda):
${cats}

Para cada tipo da una razón breve (máx. 20 palabras, en español) de por qué encaja con este canal.
Además escribe "styleNotes": 1-2 frases en español que orienten qué imágenes/videos de stock buscar y el tono visual del canal (ej.: "imágenes de archivo, mapas antiguos, retratos; tono serio").

Responde SOLO con JSON, sin texto adicional:
{"suggestions":[{"category":"<id>","reason":"..."},{"category":"<id>","reason":"..."},{"category":"<id>","reason":"..."}],"styleNotes":"..."}`;
}

function heuristic(name: string, description: string): SuggestResult {
  const cats = heuristicCategories(name, description);
  return {
    engine: "heuristic",
    styleNotes: "",
    suggestions: cats.map((c, i) => ({
      category: c,
      reason:
        c === "otro"
          ? "Estilo general y equilibrado, para ajustarlo a tu gusto."
          : i === 0
            ? `El nombre o la descripción encajan con canales de ${CHANNEL_CATEGORIES[c].label.toLowerCase()}.`
            : `También podría funcionar con el estilo de ${CHANNEL_CATEGORIES[c].label.toLowerCase()}.`,
    })),
  };
}

/** Ask the logged-in CLI (Claude/Codex) for the 3 best channel types; falls back to keyword matching. */
export async function suggestChannelCategories(name: string, description: string, preferred: SceneAI | AIChoice, signal?: AbortSignal): Promise<SuggestResult> {
  if ((typeof preferred === "string" ? preferred : preferred.engine) === "none") return heuristic(name, description);
  const res = await askAI({
    prompt: buildPrompt(name, description),
    preferred,
    attempts: 1,
    timeoutMs: 3 * 60 * 1000,
    signal,
    parse: (json) => {
      const a = Answer.parse(json);
      const seen = new Set<ChannelCategory>();
      const suggestions: CategorySuggestion[] = [];
      for (const s of a.suggestions) {
        const id = s.category.trim().toLowerCase();
        if (!isCategory(id) || seen.has(id)) continue;
        seen.add(id);
        suggestions.push({ category: id, reason: s.reason.trim().slice(0, 240) });
      }
      if (!suggestions.length) throw new Error("no valid categories in AI answer");
      return { suggestions: suggestions.slice(0, 3), styleNotes: a.styleNotes.trim().slice(0, 500) };
    },
  });
  if (!res) return heuristic(name, description);
  const out: SuggestResult = { ...res.value, engine: res.engine, label: res.label };
  // Top up to 3 with the heuristic so the UI always has three cards.
  if (out.suggestions.length < 3) {
    for (const s of heuristic(name, description).suggestions) {
      if (out.suggestions.length >= 3) break;
      if (!out.suggestions.some((x) => x.category === s.category)) out.suggestions.push(s);
    }
  }
  return out;
}
