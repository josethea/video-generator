import "server-only";
import { z } from "zod";
import { askAI } from "./ai-cli";
import { densityTarget, type RawHighlight } from "./highlights";
import type { AIChoice } from "./ai-models";
import { resolveSource } from "./source-choice";
import {
  HIGHLIGHT_LABELS,
  SOURCE_PROVIDER_NAMES,
  type ChannelPreset,
  type HighlightKind,
  type SceneAI,
  type SourceProvider,
  type SourceStep,
  type Word,
} from "./types";

const shortStr = (max: number) =>
  z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v ? v.trim().slice(0, max) || undefined : undefined));

const RangeSchema = z.object({
  startWordIdx: z.coerce.number().int().min(0),
  endWordIdx: z.coerce.number().int().min(0),
  keywords: z.array(z.string().min(1)).min(1).max(6),
  mediaType: z.enum(["image", "video"]).catch("video").default("video"),
  source: z.string().optional().nullable(),
  query: shortStr(100),
  reason: shortStr(80),
});
const RangesSchema = z.array(RangeSchema).min(1);
type RawRange = z.infer<typeof RangeSchema>;
/** A scene as the AI planned it, with its source already checked against the available ones. */
export type SceneRange = Omit<RawRange, "source"> & { source: SourceStep };

/** When the AI should pick each source (only the available ones are shown to it). */
const SOURCE_HELP: Record<SourceProvider, string> = {
  google:
    "MANUAL (the user picks the image). REQUIRED whenever the scene shows a specific real person/character/author, a specific historical event or news fact, a specific brand, product, artwork, film or moment that generic stock cannot show. Give a precise \"query\".",
  wikimedia:
    "automatic, free archive: named places, cities, monuments, buildings, maps, flags, documents, paintings, old/public-domain photos, scientific images. Give a precise \"query\" (proper names work well).",
  openverse:
    "automatic, Creative Commons photos: somewhat specific subjects without a specific person (an animal species, an object, a type of place, a city view).",
  pexels: "automatic stock, high quality: generic B-roll, emotions, actions, atmosphere, people doing things, nature, cities. Prefer \"video\" when there is motion.",
  pixabay: "automatic stock, like Pexels (use it to vary the look; also has illustrations).",
  brave:
    "automatic web image search: specific subjects that are not people or events when Wikimedia probably has nothing (results may have copyright).",
};

const optStr = z.string().optional().nullable().transform((v) => v ?? undefined);
const itemStr = z
  .union([z.string(), z.number()])
  .optional()
  .nullable()
  .transform((v) => (v == null ? undefined : String(v)));
const HighlightSchema = z.object({
  kind: z.string(),
  text: optStr,
  secondaryText: optStr,
  emphasis: z.array(z.string()).optional().nullable().transform((v) => v ?? undefined),
  tag: optStr,
  countryCode: optStr,
  items: z
    .array(z.object({ label: itemStr, value: itemStr }))
    .optional()
    .nullable()
    .transform((v) => v ?? undefined),
  startWordIdx: z.coerce.number().int().min(0),
  endWordIdx: z.coerce.number().int().min(0).optional(),
  position: optStr,
});

/** What each kind means, with an example, for the prompt. */
const KIND_HELP: Record<HighlightKind, string> = {
  headline: 'key statement of the moment. text ≤ 60 chars; "emphasis": 1-3 words copied from text to draw in accent color. {"kind":"headline","text":"El cártel más poderoso del mundo","emphasis":["más poderoso"]}',
  profile: 'a person/character/author introduced by name. text = name, secondaryText = role/description, tag = life years if stated. {"kind":"profile","text":"Pablo Escobar","secondaryText":"Líder del cartel de Medellín","tag":"1949–1993"}',
  place: 'a place named in the narration. text = place, secondaryText = region/country, countryCode = ISO 3166-1 alpha-2 ONLY if sure. {"kind":"place","text":"Medellín","secondaryText":"Antioquia, Colombia","countryCode":"CO"}',
  number: 'a key figure. text = the number with its unit, secondaryText = what it measures (optional). {"kind":"number","text":"10.994 m","secondaryText":"de profundidad"}',
  date: 'a significant date. text = the date as said, secondaryText = what happened (optional). {"kind":"date","text":"9 de noviembre de 1989","secondaryText":"Cae el muro de Berlín"}',
  timeline: 'an event in a chronology. text = year, secondaryText = what happened. {"kind":"timeline","text":"1969","secondaryText":"Llegada a la Luna"}',
  compare: 'two things compared. text = short title, items = EXACTLY 2 {label,value}. {"kind":"compare","text":"Altura","items":[{"label":"Everest","value":"8.849 m"},{"label":"Mont Blanc","value":"4.808 m"}]}',
  list: 'an enumeration. text = short title, items = 2-3 {label,value?}. {"kind":"list","text":"Ingredientes","items":[{"label":"Harina"},{"label":"Agua"},{"label":"Sal"}]}',
  quote: 'a literal quote. text = the quote (no quotation marks), secondaryText = who said it. {"kind":"quote","text":"Plata o plomo","secondaryText":"Pablo Escobar"}',
  phrase: 'a short impact word/phrase (1-4 words). {"kind":"phrase","text":"Nunca lo encontraron"}',
};

function buildPrompt(words: Word[], language: string, preset: ChannelPreset, available: SourceProvider[], fromScript = false) {
  const lines: string[] = [];
  // Compact transcript: one line per ~12 words, each prefixed with the index of its first word
  for (let i = 0; i < words.length; i += 12) {
    const chunk = words.slice(i, i + 12);
    lines.push(`[${i}] ${chunk.map((w) => w.text).join(" ")} (t=${chunk[0].start.toFixed(1)}s)`);
  }
  const duration = words.length ? words[words.length - 1].end : 0;
  const density = preset.highlights?.density ?? "ninguna";
  const kinds = (preset.highlights?.kinds ?? []).filter((k) => k in KIND_HELP);
  const wantHighlights = density !== "ninguna" && kinds.length > 0;
  const target = densityTarget(density, duration);
  const fmt = (n: number) => String(Math.round(n * 10) / 10);
  const style = preset.styleNotes?.trim();

  const highlightRules = wantHighlights
    ? `
ALSO detect on-screen highlight texts ("highlights") for the viewer: key data and numbers, places, dates, people/characters/authors, quotes, headlines, comparisons, lists, timeline events.
- Allowed kinds (use ONLY these):
${kinds.map((k) => `  * ${k} (${HIGHLIGHT_LABELS[k]}): ${KIND_HELP[k]}`).join("\n")}
- Aim for about ${target} highlights over the ${fmt(duration)} s of narration (fewer if the narration has nothing worth showing; never pad), spread over the video, never two at the same moment.
- startWordIdx/endWordIdx = the words where that item is SAID in the transcript (the highlight appears when the first word is spoken).
- Texts in the transcript's language, short: main text ≤ 60 characters (quotes may be a bit longer), secondaryText ≤ 50.
- Only facts actually stated in the narration: never invent names, numbers, years or places. Use the spelling of names/numbers with normal formatting (e.g. "50 %", "3 millones", "1.200 km").
- Optional "position": one of center, center-left, center-right, top-center, bottom-center, top-left, top-right, bottom-left, bottom-right (omit it to use the default).`
    : "";

  const example = wantHighlights
    ? `{"scenes":[${SCENE_EXAMPLE}],"highlights":[{"kind":"place","text":"Cancún","secondaryText":"Quintana Roo, México","countryCode":"MX","startWordIdx":5,"endWordIdx":5}]}`
    : `{"scenes":[${SCENE_EXAMPLE}],"highlights":[]}`;
  const sources = available.map((p) => `  * ${p} (${SOURCE_PROVIDER_NAMES[p]}): ${SOURCE_HELP[p]}`).join("\n");

  return `You are a video editor building a faceless YouTube video from a voice-over.
The transcript below (language: ${language || "auto"}) has ${words.length} words, indexed from 0.
Each line starts with [n] = index of its first word, then the words, then the time of that first word.${
    fromScript
      ? "\nThe words come from the author's own script (timed against the audio): names, numbers and spelling are correct, copy them exactly as written in every text you write."
      : ""
  }

Split the WHOLE transcript into consecutive visual scenes. YOU decide the rhythm from the narration:
- Start a new scene where the visual idea or the subject changes, always at a sentence or clause boundary.
- Follow the voice-over's pace: fast sentences, enumerations and tension → short scenes; calm, reflective passages → longer ones.
  Usually 2-10 s per scene; never shorter than about 1.5 s or longer than about 12 s (use the t= times).
- Scenes must be contiguous and cover every word: the first starts at 0, each next startWordIdx = previous endWordIdx + 1, the last ends at ${words.length - 1}.

For each scene choose WHERE its visual comes from ("source"), using ONLY these available sources:
${sources}
- Pick what best shows what the narration says at that moment. A specific person or historical fact → google, always.
- Do not use the same source for more than 3 scenes in a row unless the content really requires it; alternate pexels and pixabay for generic footage.
- "keywords": 2-4 short ENGLISH stock-footage search terms for a concrete, filmable visual (e.g. "city skyline night", "hands typing laptop"), not abstract ideas. Always give them (they are the backup search).
- "query": for google, wikimedia, openverse and brave, a SHORT precise search of 2-4 words built on proper names (e.g. "Pablo Escobar", "Berlin Wall 1989").
  ALWAYS IN ENGLISH, for every source including google, whatever the transcript's language: translate the description and use the usual English form of names, e.g. "fall of the Berlin Wall", "Brandenburg Gate", "Mikhail Gorbachev". Omit it for pexels/pixabay.
- Every search text you write ("keywords" and "query") must be English: no Spanish or other-language words except proper names that have no English form.
- "reason": 2-6 words in the transcript's language saying what the scene must show (e.g. "Personaje: Pablo Escobar", "Lugar: Medellín", "Ambiente: ciudad de noche").
- mediaType: "video" for action/motion, "image" for static subjects (google, wikimedia, openverse and brave are always "image").${style ? `\n- Channel style guidance for the visuals: ${style}` : ""}
${highlightRules}

Answer with ONLY a JSON object, no prose and no code fences, like:
${example}

TRANSCRIPT:
${lines.join("\n")}`;
}

const SCENE_EXAMPLE = `{"startWordIdx":0,"endWordIdx":14,"keywords":["ocean waves","beach sunset"],"mediaType":"video","source":"pexels","reason":"Ambiente: playa al atardecer"},{"startWordIdx":15,"endWordIdx":24,"keywords":["drug lord portrait","1980s colombia"],"mediaType":"image","source":"google","query":"Pablo Escobar 1989","reason":"Personaje: Pablo Escobar"}`;

function validateRanges(raw: RawRange[], wordCount: number, available: SourceProvider[]): SceneRange[] {
  const ranges: SceneRange[] = raw.map(({ source, ...r }) => {
    const step = resolveSource(source, r.mediaType, available);
    return { ...r, mediaType: step.type, source: step };
  });
  const sorted = [...ranges].sort((a, b) => a.startWordIdx - b.startWordIdx);
  if (sorted[0].startWordIdx !== 0) sorted[0].startWordIdx = 0;
  for (const r of sorted) {
    if (r.startWordIdx >= wordCount) throw new Error("scene index out of range");
  }
  return sorted;
}

/** Parse the AI answer: {"scenes":[...],"highlights":[...]} or a bare array of scenes (old format). */
function parseAnswer(json: unknown, wordCount: number, available: SourceProvider[]): { ranges: SceneRange[]; highlights: RawHighlight[] } {
  if (Array.isArray(json)) return { ranges: validateRanges(RangesSchema.parse(json), wordCount, available), highlights: [] };
  const obj = (json ?? {}) as { scenes?: unknown; highlights?: unknown };
  const ranges = validateRanges(RangesSchema.parse(obj.scenes), wordCount, available);
  const highlights: RawHighlight[] = [];
  if (Array.isArray(obj.highlights)) {
    for (const h of obj.highlights) {
      // Bad highlights are dropped one by one; they never invalidate the scenes.
      const r = HighlightSchema.safeParse(h);
      if (r.success && r.data.startWordIdx < wordCount) highlights.push(r.data);
    }
  }
  return { ranges, highlights };
}

/**
 * Ask the chosen CLI (then the other one) to split the transcript into scenes and, in the same
 * answer, detect the highlight texts. Returns null when no AI answered usably; the caller then
 * uses fallbackSplit + heuristicHighlights.
 */
export async function splitWithAI(
  words: Word[],
  language: string,
  preferred: SceneAI | AIChoice,
  preset: ChannelPreset,
  available: SourceProvider[],
  log: (msg: string) => void,
  signal?: AbortSignal,
  fromScript = false,
): Promise<{ ranges: SceneRange[]; highlights: RawHighlight[]; engine: string } | null> {
  if (preferred === "none" || words.length === 0) return null;
  const res = await askAI({
    prompt: buildPrompt(words, language, preset, available, fromScript),
    preferred,
    parse: (json) => parseAnswer(json, words.length, available),
    log: (_m, engine, attempt) => log(`Dividiendo en escenas y detectando textos destacados con ${engine} (intento ${attempt})…`),
    signal,
  });
  if (!res) return null;
  return { ...res.value, engine: res.label };
}

/** Exposed for tests / debugging the prompt. */
export const __test = { buildPrompt, parseAnswer };
