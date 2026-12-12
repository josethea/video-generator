import type { Scene, Word, AssetType, Motion, Transition, SourceStep } from "./types";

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

/** Cut point between word i-1 and word i: the midpoint of the silence between them. */
function cutBefore(words: Word[], i: number) {
  if (i <= 0) return 0;
  return (words[i - 1].end + words[i].start) / 2;
}

/** Deterministic split used when no AI CLI is available: sentence ends and pauses, 3-8 s per scene. */
export function fallbackSplit(words: Word[], duration: number): Scene[] {
  if (words.length === 0) return [makeScene(0, duration, words)];
  const minS = 3;
  const maxS = 8;
  const commaS = minS + (maxS - minS) / 2;
  const cuts: number[] = [];
  let sceneStart = 0;
  for (let i = 1; i < words.length; i++) {
    const t = cutBefore(words, i);
    const len = t - sceneStart;
    const prev = words[i - 1];
    const sentenceEnd = /[.!?…]$/.test(prev.text);
    const pause = words[i].start - prev.end > 0.45;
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
  return scenes;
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
): Scene[] {
  const sorted = [...ranges]
    .filter((r) => r.startWordIdx >= 0 && r.startWordIdx < words.length)
    .sort((a, b) => a.startWordIdx - b.startWordIdx);
  const scenes = sorted.map((r, i) => {
    const start = i === 0 ? 0 : cutBefore(words, r.startWordIdx);
    const next = sorted[i + 1];
    const end = next ? cutBefore(words, next.startWordIdx) : duration;
    return makeScene(start, end, words, {
      keywords: r.keywords.slice(0, 4),
      mediaType: r.mediaType,
      ...(r.source ? { source: r.source } : {}),
      ...(r.query ? { query: r.query } : {}),
      ...(r.reason ? { sourceReason: r.reason } : {}),
    });
  });
  return normalizeScenes(scenes, duration, words);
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

/** Snap a time to the nearest gap between words. */
export function snapToWordBoundary(words: Word[], t: number) {
  if (words.length === 0) return t;
  let best = t;
  let bestDist = Infinity;
  for (let i = 1; i < words.length; i++) {
    const c = cutBefore(words, i);
    const d = Math.abs(c - t);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

export function splitSceneAt(scenes: Scene[], words: Word[], t: number): Scene[] {
  const idx = scenes.findIndex((s) => t > s.start && t < s.end);
  if (idx < 0) return scenes;
  const s = scenes[idx];
  const cut = snapToWordBoundary(words, t);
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
