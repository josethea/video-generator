import type { Scene, Word, AssetType, Motion, Transition, SourceStep, Silence } from "./types";
import { cutTime, pauseBefore } from "./silence-math";

export function newId(prefix = "s") {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function textForRange(words: Word[], start: number, end: number) {
  return words
    .filter((w) => {
      const mid = (w.start + w.end) / 2;
      return mid >= start && mid < end;
    })
    .map((w) => w.text)
    .join(" ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}

export function makeScene(
  start: number,
  end: number,
  words: Word[],
  partial: Partial<Scene> = {},
): Scene {
  return {
    id: newId(),
    start,
    end,
    text: textForRange(words, start, end),
    keywords: [],
    mediaType: "video",
    alternatives: [],
    motion: "zoom-in",
    transition: "fade",
    ...partial,
  };
}

/** Make scenes contiguous: first starts at 0, last ends at duration, no gaps/overlaps. */
export function normalizeScenes(scenes: Scene[], duration: number, words: Word[]): Scene[] {
  const sorted = [...scenes].sort((a, b) => a.start - b.start).filter((s) => s.end > s.start);
  if (sorted.length === 0) return [makeScene(0, duration, words)];
  return sorted.map((s, i) => {
    const start = i === 0 ? 0 : sorted[i - 1].end;
    const end = i === sorted.length - 1 ? duration : Math.max(s.end, start + 0.2);
    const fixed = { ...s, start, end };
    if (i < sorted.length - 1) sorted[i] = fixed;
    return { ...fixed, text: textForRange(words, start, end) };
  });
}

/** Cut point between word i-1 and word i: inside the real pause there (see cutTime), else the gap's middle. */
function cutBefore(words: Word[], i: number, silences: Silence[] = []) {
  return cutTime(words, i, silences);
}

/** A pause long enough to cut a scene on. */
const CUT_PAUSE = 0.25;

/**
 * Move a scene start to a real pause: if word i doesn't come after one, the nearest word within
 * ±3 that does (sentence ends first, then the closest). Never crosses the neighbouring starts.
 */
export function snapStartToPause(words: Word[], i: number, silences: Silence[], lo: number, hi: number) {
  if (!silences.length || pauseBefore(words, i, silences) >= CUT_PAUSE) return i;
  let best = i;
  let bestScore = -Infinity;
  for (let d = -3; d <= 3; d++) {
    const j = i + d;
    if (d === 0 || j <= lo || j >= hi || j <= 0 || j >= words.length) continue;
    const pause = pauseBefore(words, j, silences);
    if (pause < CUT_PAUSE) continue;
    const sentence = /[.!?…:;]["»”)]?$/.test(words[j - 1].text) ? 2 : /[,]$/.test(words[j - 1].text) ? 1 : 0;
    const score = sentence * 10 + Math.min(pause, 1.5) * 2 - Math.abs(d);
    if (score > bestScore) {
      bestScore = score;
      best = j;
    }
  }
  return best;
}

/** Longest a scene may last (seconds). Longer ones are split by capSceneLength. */
export const MAX_SCENE = 6;
/** Shortest piece capSceneLength makes when it has to split a scene. */
const MIN_PIECE = 1.2;
/** Words that lean on the next one (articles, prepositions…): a cut right after them breaks a phrase. */
const CLINGS = new Set(
  "el la los las lo un una unos unas al del de en a con por para sin sobre entre hasta desde hacia su sus mi mis tu tus nuestro nuestra este esta estos estas ese esa esos esas aquel aquella muy más menos tan the a an of to in on at by for with from into its his her their our my your this that these those very".split(" "),
);
/** Words that open a new clause: a good place to start a scene. */
const OPENS = new Set(
  "y e o u pero que porque cuando donde mientras aunque si pues entonces luego después antes así incluso and but or because when where while although if so then which who".split(" "),
);
const normWord = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Deterministic split used when no AI CLI is available: sentence ends and pauses, 2.5-5.5 s per scene. */
export function fallbackSplit(words: Word[], duration: number, silences: Silence[] = []): Scene[] {
  if (words.length === 0) return [makeScene(0, duration, words)];
  const minS = 2.5;
  const maxS = 5.5;
  const commaS = minS + (maxS - minS) / 2;
  const cuts: number[] = [];
  let sceneStart = 0;
  for (let i = 1; i < words.length; i++) {
    const t = cutBefore(words, i, silences);
    const len = t - sceneStart;
    const prev = words[i - 1];
    const sentenceEnd = /[.!?…]$/.test(prev.text);
    const pause = silences.length ? pauseBefore(words, i, silences) >= 0.35 : words[i].start - prev.end > 0.45;
    const commaEnd = /[,;:]$/.test(prev.text);
    if (len >= maxS || (len >= minS && (sentenceEnd || pause)) || (len >= commaS && commaEnd)) {
      cuts.push(t);
      sceneStart = t;
    }
  }
  const bounds = [0, ...cuts, duration];
  // merge a too-short tail into the previous scene
  if (bounds.length > 2 && duration - bounds[bounds.length - 2] < Math.min(1.5, minS)) bounds.splice(bounds.length - 2, 1);
  const scenes: Scene[] = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const sc = makeScene(bounds[i], bounds[i + 1], words);
    sc.keywords = guessKeywords(sc.text);
    scenes.push(sc);
  }
  return capSceneLength(scenes, words, silences);
}

/**
 * Split every scene longer than `max` seconds into the fewest pieces of at most `max` s, cutting at
 * the best word boundaries inside it: real pauses first, then sentence ends, then commas, with pieces
 * of similar length. Where the voice gives no boundary (a long silence or a very long word), it cuts
 * on the clock. Pieces keep the scene's search terms and source; `splitPart` (1, 2…) tells the stock
 * step to take a different result for each piece, so the same clip doesn't play twice in a row.
 */
export function capSceneLength(scenes: Scene[], words: Word[], silences: Silence[] = [], max = MAX_SCENE): Scene[] {
  const out: Scene[] = [];
  for (const sc of scenes) {
    const len = sc.end - sc.start;
    if (len <= max + 1e-6) {
      out.push(sc);
      continue;
    }
    // Candidate cut points: word boundaries strictly inside the scene, with a cost (lower = better).
    const pts: { t: number; cost: number }[] = [];
    for (let i = 1; i < words.length; i++) {
      if (words[i].start < sc.start) continue;
      if (words[i - 1].end > sc.end) break;
      const t = cutBefore(words, i, silences);
      if (t <= sc.start + MIN_PIECE - 0.01 || t >= sc.end - MIN_PIECE + 0.01) continue;
      const prev = words[i - 1].text;
      const pause = silences.length ? pauseBefore(words, i, silences) : Math.max(0, words[i].start - words[i - 1].end);
      let cost = 6;
      if (pause >= CUT_PAUSE) cost -= 2 + Math.min(pause, 1);
      if (/[.!?…]["»”)]?$/.test(prev)) cost -= 2;
      else if (/[,;:]["»”)]?$/.test(prev)) cost -= 1;
      else if (CLINGS.has(normWord(prev))) cost += 4; // "un | trozo", "de | la": never split those
      if (OPENS.has(normWord(words[i].text))) cost -= 1; // "… | y luego", "… | que dice"
      pts.push({ t, cost });
    }
    // Clock points fill any stretch with no boundary, so a valid split always exists.
    const fixed = [sc.start, ...pts.map((p) => p.t), sc.end];
    for (let k = 0; k < fixed.length - 1; k++) {
      for (let t = fixed[k] + max * 0.5; t < fixed[k + 1] - 0.3; t += max * 0.5) pts.push({ t, cost: 12 });
    }
    pts.sort((a, b) => a.t - b.t);
    const nodes = [{ t: sc.start, cost: 0 }, ...pts, { t: sc.end, cost: 0 }];
    const ideal = len / Math.ceil(len / max);
    // Shortest path: each piece ≤ max; every cut costs (fewer pieces win) plus its boundary quality
    // and how far the piece is from the ideal even length.
    const best = new Array<number>(nodes.length).fill(Infinity);
    const from = new Array<number>(nodes.length).fill(-1);
    best[0] = 0;
    for (let j = 1; j < nodes.length; j++) {
      for (let i = j - 1; i >= 0; i--) {
        const d = nodes[j].t - nodes[i].t;
        if (d > max + 1e-6) break;
        if (d < MIN_PIECE - 0.01 && !(i === 0 && j === nodes.length - 1)) continue;
        if (best[i] === Infinity) continue;
        const c = best[i] + 20 + nodes[j].cost + Math.abs(d - ideal) * 0.8;
        if (c < best[j]) {
          best[j] = c;
          from[j] = i;
        }
      }
    }
    const last = nodes.length - 1;
    if (best[last] === Infinity) {
      out.push(sc); // cannot happen with clock points; keep the scene rather than lose it
      continue;
    }
    const cuts: number[] = [];
    for (let j = from[last]; j > 0; j = from[j]) cuts.unshift(nodes[j].t);
    const bounds = [sc.start, ...cuts, sc.end];
    for (let k = 0; k < bounds.length - 1; k++) {
      out.push(
        k === 0
          ? { ...sc, end: bounds[1], text: textForRange(words, sc.start, bounds[1]) }
          : {
              ...sc,
              id: newId(),
              start: bounds[k],
              end: bounds[k + 1],
              text: textForRange(words, bounds[k], bounds[k + 1]),
              splitPart: k,
              motion: k % 2 ? (sc.motion === "zoom-in" ? "zoom-out" : sc.motion === "zoom-out" ? "zoom-in" : sc.motion) : sc.motion,
            },
      );
    }
  }
  return out;
}

const STOP = new Set(
  "el la los las un una unos unas de del al a en y o que se su sus es son por para con sin como más pero lo le les ya muy este esta esto estos estas ese esa eso the a an of to in and or is are was were be it this that for with on at by from as".split(
    " ",
  ),
);

/** Crude keyword guess (used only by the fallback). */
export function guessKeywords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOP.has(w));
  const counts = new Map<string, number>();
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, 3)
    .map(([w]) => w);
}

/** Scenes from AI output expressed as word-index ranges. */
export function scenesFromWordRanges(
  words: Word[],
  duration: number,
  ranges: {
    startWordIdx: number;
    endWordIdx: number;
    keywords: string[];
    mediaType: AssetType;
    source?: SourceStep;
    query?: string;
    reason?: string;
  }[],
  silences: Silence[] = [],
): Scene[] {
  const sorted = [...ranges]
    .filter((r) => r.startWordIdx >= 0 && r.startWordIdx < words.length)
    .sort((a, b) => a.startWordIdx - b.startWordIdx);
  // The AI picks the words; the cut moves to the real pause nearby (±3 words) when there is one.
  const starts = sorted.map((r) => r.startWordIdx);
  for (let i = 1; i < starts.length; i++) {
    const lo = starts[i - 1];
    const hi = i + 1 < starts.length ? starts[i + 1] : words.length;
    const j = snapStartToPause(words, starts[i], silences, lo, hi);
    // keep scenes at least ~1.5 s long on both sides
    const prevStart = i === 1 ? 0 : cutBefore(words, lo, silences);
    const cut = cutBefore(words, j, silences);
    const nextCut = hi < words.length ? cutBefore(words, hi, silences) : duration;
    if (cut - prevStart >= 1.5 && nextCut - cut >= 1.5) starts[i] = j;
  }
  const scenes = sorted.map((r, i) => {
    const start = i === 0 ? 0 : cutBefore(words, starts[i], silences);
    const end = i + 1 < starts.length ? cutBefore(words, starts[i + 1], silences) : duration;
    return makeScene(start, end, words, {
      keywords: r.keywords.slice(0, 4),
      mediaType: r.mediaType,
      ...(r.source ? { source: r.source } : {}),
      ...(r.query ? { query: r.query } : {}),
      ...(r.reason ? { sourceReason: r.reason } : {}),
    });
  });
  return capSceneLength(normalizeScenes(scenes, duration, words), words, silences);
}

/**
 * Rotate the channel's transitions and camera motions over the scenes: scene i gets
 * transitions[i % n] and motions[i % m]. Empty lists keep what the scenes already have.
 */
export function applyStyleRotation(scenes: Scene[], transitions: Transition[], motions: Motion[]): Scene[] {
  return scenes.map((s, i) => ({
    ...s,
    transition: transitions.length ? transitions[i % transitions.length] : s.transition,
    motion: motions.length ? motions[i % motions.length] : s.motion,
  }));
}

/** Snap a time to the nearest gap between words (inside its pause when the silence map is known). */
export function snapToWordBoundary(words: Word[], t: number, silences: Silence[] = []) {
  if (words.length === 0) return t;
  let best = t;
  let bestDist = Infinity;
  for (let i = 1; i < words.length; i++) {
    const c = cutBefore(words, i, silences);
    const d = Math.abs(c - t);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

export function splitSceneAt(scenes: Scene[], words: Word[], t: number, silences: Silence[] = []): Scene[] {
  const idx = scenes.findIndex((s) => t > s.start && t < s.end);
  if (idx < 0) return scenes;
  const s = scenes[idx];
  const cut = snapToWordBoundary(words, t, silences);
  if (cut - s.start < 0.5 || s.end - cut < 0.5) return scenes;
  const a = { ...s, end: cut, text: textForRange(words, s.start, cut) };
  const b = makeScene(cut, s.end, words, {
    keywords: s.keywords,
    mediaType: s.mediaType,
    asset: s.asset,
    alternatives: s.alternatives,
    motion: s.motion === "zoom-in" ? "zoom-out" : "zoom-in",
    transition: s.transition,
  });
  const out = [...scenes];
  out.splice(idx, 1, a, b);
  return out;
}

export function mergeWithNext(scenes: Scene[], words: Word[], id: string): Scene[] {
  const idx = scenes.findIndex((s) => s.id === id);
  if (idx < 0 || idx >= scenes.length - 1) return scenes;
  const a = scenes[idx];
  const b = scenes[idx + 1];
  const merged = { ...a, end: b.end, text: textForRange(words, a.start, b.end) };
  const out = [...scenes];
  out.splice(idx, 2, merged);
  return out;
}

/** Move the boundary between scene idx and idx+1. */
export function moveBoundary(scenes: Scene[], words: Word[], idx: number, t: number): Scene[] {
  if (idx < 0 || idx >= scenes.length - 1) return scenes;
  const a = scenes[idx];
  const b = scenes[idx + 1];
  const cut = Math.min(Math.max(snapToWordBoundary(words, t), a.start + 0.5), b.end - 0.5);
  const out = [...scenes];
  out[idx] = { ...a, end: cut, text: textForRange(words, a.start, cut) };
  out[idx + 1] = { ...b, start: cut, text: textForRange(words, cut, b.end) };
  return out;
}
