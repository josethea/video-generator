// Textos destacados: from AI output (word indices) to timed overlays, plus a no-AI heuristic.
// Pure module (no "server-only", no path aliases, type-only imports) so it runs in the browser,
// on the server and under `node --experimental-strip-types` for tests.
import type {
  Highlight,
  HighlightDensity,
  HighlightItem,
  HighlightKind,
  HighlightPosition,
  Scene,
  Word,
} from "./types";

/** A highlight as the AI returns it: positioned by word indices, not seconds. */
export type RawHighlight = {
  kind: string;
  text?: string;
  secondaryText?: string;
  emphasis?: string[];
  tag?: string;
  countryCode?: string;
  items?: { label?: string; value?: string }[];
  startWordIdx: number;
  endWordIdx?: number;
  position?: string;
};

// Local copies of value constants (kept in sync with lib/types.ts by the Record types).
const KINDS: Record<HighlightKind, true> = {
  headline: true, profile: true, place: true, number: true, date: true,
  timeline: true, compare: true, list: true, quote: true, phrase: true,
};
const POSITIONS: Record<HighlightPosition, true> = {
  center: true, "center-left": true, "center-right": true, "top-center": true, "bottom-center": true,
  "top-left": true, "top-right": true, "bottom-left": true, "bottom-right": true,
};

export const MIN_HL_SEC = 2.5;
export const MAX_HL_SEC = 6;
/** Shortest highlight we accept after clipping to scenes/neighbours. */
const MIN_VISIBLE_SEC = 1.2;
/** How far a highlight may spill into the next scene when its own scene is too short. */
const SPILL_SEC = 1.5;
/** Breathing room between consecutive highlights. */
const GAP_SEC = 0.2;
/** Seconds of narration per highlight, by density. */
export const DENSITY_INTERVAL: Record<Exclude<HighlightDensity, "ninguna">, number> = { baja: 30, media: 15, alta: 8 };

export function isHighlightKind(k: unknown): k is HighlightKind {
  return typeof k === "string" && k in KINDS;
}

export function isHighlightPosition(p: unknown): p is HighlightPosition {
  return typeof p === "string" && p in POSITIONS;
}

export function defaultPosition(kind: HighlightKind): HighlightPosition {
  if (kind === "profile" || kind === "place") return "bottom-left";
  if (kind === "number" || kind === "date" || kind === "timeline") return "center-right";
  return "center";
}

/** Max number of highlights for a narration of `duration` seconds (25 % above the target, as a safety net). */
export function densityCap(density: HighlightDensity, duration: number): number {
  if (density === "ninguna") return 0;
  return Math.max(1, Math.ceil((duration / DENSITY_INTERVAL[density]) * 1.25));
}

/** Target count we ask the AI for (a bit below the cap). */
export function densityTarget(density: HighlightDensity, duration: number): number {
  if (density === "ninguna") return 0;
  return Math.max(1, Math.round(duration / DENSITY_INTERVAL[density]));
}

export function highlightId() {
  return `h_${Math.random().toString(36).slice(2, 10)}`;
}

function countWords(s: string | undefined) {
  return s ? s.split(/\s+/).filter(Boolean).length : 0;
}

/** Number of words displayed on screen (drives how long the highlight stays). */
export function displayedWordCount(h: Pick<Highlight, "text" | "secondaryText" | "tag" | "items">) {
  let n = countWords(h.text) + countWords(h.secondaryText) + countWords(h.tag);
  for (const it of h.items ?? []) n += countWords(it.label) + countWords(it.value);
  return n;
}

export function idealDuration(h: Pick<Highlight, "text" | "secondaryText" | "tag" | "items">) {
  return Math.min(MAX_HL_SEC, Math.max(MIN_HL_SEC, 1 + 0.35 * displayedWordCount(h)));
}

function clean(s: unknown, max: number): string | undefined {
  if (typeof s !== "string") return undefined;
  let t = s.replace(/\s+/g, " ").trim();
  if (!t) return undefined;
  if (t.length > max) {
    const cut = t.slice(0, max);
    const sp = cut.lastIndexOf(" ");
    t = (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:.]+$/, "") + "…";
  }
  return t;
}

function sceneAt(scenes: Scene[], t: number): Scene | undefined {
  return scenes.find((s) => t >= s.start && t < s.end) ?? (t >= (scenes[scenes.length - 1]?.end ?? 0) ? scenes[scenes.length - 1] : undefined);
}

/** Validate/normalize the content fields of one highlight. Returns null when unusable. */
export function sanitizeContent(
  raw: Pick<RawHighlight, "kind" | "text" | "secondaryText" | "emphasis" | "tag" | "countryCode" | "items" | "position">,
): Omit<Highlight, "id" | "start" | "end" | "sceneId"> | null {
  if (!isHighlightKind(raw.kind)) return null;
  const kind = raw.kind;
  const text = clean(raw.text, kind === "quote" ? 140 : 80) ?? "";
  const out: Omit<Highlight, "id" | "start" | "end" | "sceneId"> = {
    kind,
    text,
    position: isHighlightPosition(raw.position) ? raw.position : defaultPosition(kind),
  };
  const secondary = clean(raw.secondaryText, 80);
  if (secondary) out.secondaryText = secondary;

  if (kind === "compare" || kind === "list") {
    const items: HighlightItem[] = (Array.isArray(raw.items) ? raw.items : [])
      .map((it) => ({ label: clean(it?.label, 40) ?? "", value: clean(it?.value, 40) ?? "" }))
      .filter((it) => it.label || it.value);
    if (kind === "compare" && items.length !== 2) return null;
    if (kind === "list" && items.length < 2) return null;
    out.items = items.slice(0, 3);
  } else if (!text) {
    return null;
  }

  if (kind === "headline" && Array.isArray(raw.emphasis)) {
    const lower = text.toLowerCase();
    const emph = raw.emphasis
      .map((e) => (typeof e === "string" ? e.trim() : ""))
      .filter((e) => e && lower.includes(e.toLowerCase()))
      .slice(0, 3);
    if (emph.length) out.emphasis = emph;
  }
  if (kind === "profile") {
    const tag = clean(raw.tag, 30);
    if (tag) out.tag = tag;
  }
  if (kind === "place" && typeof raw.countryCode === "string" && /^[a-z]{2}$/i.test(raw.countryCode.trim())) {
    out.countryCode = raw.countryCode.trim().toUpperCase();
  }
  return out;
}

/**
 * Turn AI highlights (word indices) into timed highlights:
 * starts when the first word is said, lasts 2.5-6 s depending on how much text it shows,
 * never runs past its scene (may spill 1.5 s into the next one when the scene is too short),
 * never overlaps the previous one, and the total respects the density cap.
 */
export function buildHighlights(
  raw: RawHighlight[],
  words: Word[],
  scenes: Scene[],
  density: HighlightDensity,
  allowedKinds: HighlightKind[],
): Highlight[] {
  if (density === "ninguna" || words.length === 0 || scenes.length === 0) return [];
  const allowed = new Set(allowedKinds);
  const audioEnd = Math.max(scenes[scenes.length - 1].end, words[words.length - 1].end);

  type Cand = Omit<Highlight, "start" | "end"> & { start: number; ideal: number };
  const cands: Cand[] = [];
  for (const r of raw) {
    if (!r || !isHighlightKind(r.kind) || !allowed.has(r.kind)) continue;
    const idx = Number(r.startWordIdx);
    if (!Number.isInteger(idx) || idx < 0 || idx >= words.length) continue;
    const content = sanitizeContent(r);
    if (!content) continue;
    cands.push({ ...content, id: highlightId(), start: words[idx].start, ideal: idealDuration(content) });
  }
  cands.sort((a, b) => a.start - b.start);

  const placed: Highlight[] = [];
  for (const c of cands) {
    const prev = placed[placed.length - 1];
    let start = c.start;
    if (prev && start < prev.end + GAP_SEC) start = prev.end + GAP_SEC;
    if (start >= audioEnd - MIN_VISIBLE_SEC) continue;
    const sc = sceneAt(scenes, start);
    let limit = sc ? sc.end : audioEnd;
    if (limit - start < MIN_VISIBLE_SEC) limit = Math.min(limit + SPILL_SEC, audioEnd);
    const end = Math.min(start + c.ideal, limit, audioEnd);
    // A highlight pushed too far from where it is said makes no sense: drop it.
    if (end - start < MIN_VISIBLE_SEC || start - c.start > 2) continue;
    const h: Highlight = { ...c, start: round2(start), end: round2(end), sceneId: sceneAt(scenes, start)?.id };
    delete (h as Partial<Cand>).ideal;
    placed.push(h);
  }
  return capByDensity(placed, densityCap(density, audioEnd));
}

/** Keep at most `cap` highlights, dropping the most crowded ones first so the rest stay spread out. */
function capByDensity(list: Highlight[], cap: number): Highlight[] {
  const out = [...list];
  while (out.length > cap) {
    let worst = 0;
    let worstGap = Infinity;
    for (let i = 0; i < out.length; i++) {
      const before = i > 0 ? out[i].start - out[i - 1].end : Infinity;
      const after = i < out.length - 1 ? out[i + 1].start - out[i].end : Infinity;
      const gap = Math.min(before, after);
      if (gap < worstGap) {
        worstGap = gap;
        worst = i;
      }
    }
    out.splice(worst, 1);
  }
  return out;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

/** Set sceneId to the scene that contains each highlight's start (after split/merge/moved boundaries). */
export function reassignSceneIds(highlights: Highlight[], scenes: Scene[]): Highlight[] {
  let changed = false;
  const out = highlights.map((h) => {
    const id = sceneAt(scenes, h.start)?.id;
    if (id === h.sceneId) return h;
    changed = true;
    return { ...h, sceneId: id };
  });
  return changed ? out : highlights;
}

/** Highlights visible at some point during the scene, sorted by start. */
export function highlightsInScene(highlights: Highlight[], scene: Pick<Scene, "start" | "end">): Highlight[] {
  return highlights.filter((h) => h.start < scene.end && h.end > scene.start).sort((a, b) => a.start - b.start);
}

// ---------- Heuristic fallback (no AI) ----------

const MONTHS = new Set(
  "enero febrero marzo abril mayo junio julio agosto septiembre setiembre octubre noviembre diciembre january february march april may june july august september october november december".split(
    " ",
  ),
);

/** Spoken unit after a number → how it is written on screen. */
const UNITS: Record<string, string> = {
  "%": "%",
  porciento: "%",
  percent: "%",
  millones: "millones",
  millón: "millón",
  million: "million",
  millions: "millions",
  mil: "mil",
  billones: "billones",
  billion: "billion",
  km: "km",
  kilómetros: "km",
  kilometros: "km",
  kilometers: "km",
  m: "m",
  metros: "m",
  meters: "m",
  kilos: "kg",
  kg: "kg",
  kilogramos: "kg",
  toneladas: "toneladas",
  dólares: "dólares",
  dolares: "dólares",
  dollars: "dólares",
  euros: "euros",
  años: "años",
};

function bare(t: string) {
  return t.toLowerCase().replace(/^[¿¡"'«(]+|[.,;:!?"'»)…]+$/g, "");
}

const NUM_RE = /^\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?$|^\d+(?:[.,]\d+)?$/;

/**
 * Conservative detection used when no AI is available: years ("en 1989") become dates and
 * numbers with a unit ("el 50 %", "3 millones", "8.848 metros") become figures.
 */
export function heuristicHighlights(
  words: Word[],
  scenes: Scene[],
  density: HighlightDensity,
  allowedKinds: HighlightKind[],
): Highlight[] {
  if (density === "ninguna") return [];
  const allowed = new Set(allowedKinds);
  const dateKind: HighlightKind | null = allowed.has("date") ? "date" : allowed.has("timeline") ? "timeline" : null;
  const raw: RawHighlight[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < words.length; i++) {
    const tok = bare(words[i].text);
    // "50%" written as one token
    const glued = /^(\d+(?:[.,]\d+)?)%$/.exec(tok);
    let number: string | null = null;
    let unitLen = 0;
    let unit = "";
    if (glued) {
      number = glued[1];
      unit = "%";
    } else if (NUM_RE.test(tok)) {
      const next = words[i + 1] ? bare(words[i + 1].text) : "";
      const next2 = words[i + 2] ? bare(words[i + 2].text) : "";
      if (next === "por" && next2 === "ciento") {
        unit = "%";
        unitLen = 2;
      } else if (next in UNITS || words[i + 1]?.text.trim() === "%") {
        unit = UNITS[next] ?? "%";
        unitLen = 1;
      }
      if (unit) number = tok;
    }
    if (number && unit && allowed.has("number")) {
      // "3 millones de dólares"
      let text = unit === "%" ? `${number} %` : `${number} ${unit}`;
      const after = words[i + 1 + unitLen] ? bare(words[i + 1 + unitLen].text) : "";
      const after2 = words[i + 2 + unitLen] ? bare(words[i + 2 + unitLen].text) : "";
      if ((unit === "millones" || unit === "mil" || unit === "billones") && after === "de" && (after2 === "dólares" || after2 === "euros" || after2 === "personas" || after2 === "habitantes")) {
        text += ` de ${after2}`;
      }
      if (!seen.has(text)) {
        seen.add(text);
        raw.push({ kind: "number", text, startWordIdx: i, endWordIdx: i + unitLen });
      }
      i += unitLen;
      continue;
    }
    if (dateKind && /^\d{4}$/.test(tok)) {
      const year = +tok;
      if (year < 1000 || year > 2099) continue;
      // "9 de noviembre de 1989"
      let first = i;
      let text = tok;
      const w = (k: number) => (words[k] ? bare(words[k].text) : "");
      if (i >= 2 && w(i - 1) === "de" && MONTHS.has(w(i - 2))) {
        first = i - 2;
        text = `${w(i - 2)} de ${tok}`;
        if (i >= 4 && w(i - 3) === "de" && /^\d{1,2}$/.test(w(i - 4))) {
          first = i - 4;
          text = `${w(i - 4)} de ${text}`;
        }
      }
      if (seen.has(text)) continue;
      seen.add(text);
      raw.push({ kind: dateKind, text, startWordIdx: first, endWordIdx: i });
    }
  }
  return buildHighlights(raw, words, scenes, density, allowedKinds);
}
