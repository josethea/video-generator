import type { Word } from "./types";

/**
 * Aligns the author's narration text with Whisper's words: the result has the SCRIPT's words
 * (spelling, names, numbers, punctuation) with Whisper's timings. Pure, no I/O.
 *
 * - Banded Needleman-Wunsch over normalized tokens (lowercase, no accents/punctuation).
 * - Exact or near matches (Whisper typos, a name split in two) are anchors: they take that word's time.
 * - Between two anchors, the script's words share the time Whisper heard there, by letter count.
 * - Whisper words with no script counterpart: a short run (a split name, a filler) widens its
 *   neighbour; a long one (an ad-lib) is kept as Whisper wrote it, so its subtitles don't vanish.
 * - Script words nobody said (a skipped sentence, a title) are dropped instead of flashing by.
 * - If under 60 % of the script matches, it's not this audio's text: Whisper's words are kept.
 */

export type ScriptAlignResult = {
  words: Word[];
  /** Script words that found their Whisper word. */
  matched: number;
  /** Script words considered. */
  total: number;
  applied: boolean;
};

export const MIN_MATCH_RATIO = 0.6;
/** A run of unmatched Whisper words this long (and ≥ 3 words) is an ad-lib and is kept. */
const ADLIB_SECONDS = 1.5;

export function normToken(t: string) {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/** Clean the pasted script: no markdown headings, [stage directions], emphasis marks or URLs. */
export function cleanScript(script: string) {
  return script
    .replace(/\r/g, "")
    .split("\n")
    .filter((l) => !/^\s*#{1,6}\s/.test(l))
    .join("\n")
    .replace(/\[[^\]\n]{0,80}\]/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[*_`]+/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

type Tok = { text: string; norm: string };

/** Words with their punctuation; punctuation-only pieces ("—", "…") are glued to a neighbour. */
export function tokenizeScript(script: string): Tok[] {
  const out: Tok[] = [];
  let lead = "";
  for (const raw of cleanScript(script).split(/\s+/)) {
    if (!raw) continue;
    const norm = normToken(raw);
    if (!norm) {
      if (out.length) out[out.length - 1].text += raw;
      else lead += raw;
      continue;
    }
    out.push({ text: lead + raw, norm });
    lead = "";
  }
  return out;
}

function levenshtein(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** 2 = same word, 1 = close enough (typo, name split in pieces), -1 = different. */
function similarity(a: string, b: string) {
  if (a === b) return 2;
  if (!a || !b || a[0] !== b[0]) return -1;
  const short = a.length < b.length ? a : b;
  const long = a.length < b.length ? b : a;
  if (short.length >= 3 && long.startsWith(short)) return 1;
  const max = Math.floor(long.length * 0.3);
  return max >= 1 && levenshtein(a, b, max) <= max ? 1 : -1;
}

const GAP = -1;
const NEG = -1e9;
const DIAG = 1;
const UP = 2; // script word without Whisper word
const LEFT = 3; // Whisper word without script word

type Op = { kind: "pair"; s: number; w: number; sim: number } | { kind: "script"; s: number } | { kind: "whisper"; w: number };

function align(S: Tok[], W: string[]): Op[] {
  const n = S.length;
  const m = W.length;
  const B = Math.max(400, Math.ceil(0.12 * Math.max(n, m)), Math.abs(n - m) + 50);
  const width = 2 * B + 1;
  const center = (i: number) => Math.round((i * m) / Math.max(1, n));
  const score = new Float64Array((n + 1) * width).fill(NEG);
  const trace = new Uint8Array((n + 1) * width);
  const at = (i: number, j: number) => {
    const k = j - center(i) + B;
    return k < 0 || k >= width ? -1 : i * width + k;
  };
  const get = (i: number, j: number) => {
    const k = at(i, j);
    return k < 0 ? NEG : score[k];
  };

  for (let i = 0; i <= n; i++) {
    const c = center(i);
    for (let j = Math.max(0, c - B); j <= Math.min(m, c + B); j++) {
      const k = at(i, j);
      if (i === 0 && j === 0) {
        score[k] = 0;
        continue;
      }
      let best = NEG;
      let dir = 0;
      if (i > 0 && j > 0) {
        const v = get(i - 1, j - 1) + similarity(S[i - 1].norm, W[j - 1]);
        if (v > best) {
          best = v;
          dir = DIAG;
        }
      }
      if (i > 0) {
        const v = get(i - 1, j) + GAP;
        if (v > best) {
          best = v;
          dir = UP;
        }
      }
      if (j > 0) {
        const v = get(i, j - 1) + GAP;
        if (v > best) {
          best = v;
          dir = LEFT;
        }
      }
      score[k] = best;
      trace[k] = dir;
    }
  }

  const ops: Op[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const k = at(i, j);
    const dir = k < 0 ? (i > 0 ? UP : LEFT) : trace[k] || (i > 0 ? UP : LEFT);
    if (dir === DIAG) {
      ops.push({ kind: "pair", s: i - 1, w: j - 1, sim: similarity(S[i - 1].norm, W[j - 1]) });
      i--;
      j--;
    } else if (dir === UP) {
      ops.push({ kind: "script", s: i - 1 });
      i--;
    } else {
      ops.push({ kind: "whisper", w: j - 1 });
      j--;
    }
  }
  return ops.reverse();
}

/** Split [start, end] among texts by letter count. */
function spread(texts: string[], start: number, end: number): Word[] {
  const weights = texts.map((t) => Math.max(1, normToken(t).length));
  const total = weights.reduce((a, b) => a + b, 0);
  const span = Math.max(0, end - start);
  let t = start;
  return texts.map((text, k) => {
    const d = (span * weights[k]) / total;
    const w = { text, start: t, end: t + d };
    t += d;
    return w;
  });
}

export function alignScript(whisper: Word[], script: string): ScriptAlignResult {
  const S = tokenizeScript(script);
  const total = S.length;
  const W = whisper.map((w) => normToken(w.text));
  if (!total || !whisper.length) return { words: whisper, matched: 0, total, applied: false };

  const ops = align(S, W);
  const matched = ops.filter((o) => o.kind === "pair" && o.sim > 0).length;
  if (matched / total < MIN_MATCH_RATIO) return { words: whisper, matched, total, applied: false };

  // Anchors: pairs that really match. Everything between two anchors is a "block".
  const out: Word[] = [];
  let pendingStart: number | null = null;
  let blockS: number[] = [];
  let blockW: number[] = [];

  const flush = (nextStart: number | null) => {
    const sTexts = blockS.map((s) => S[s].text);
    const ws = blockW.map((w) => whisper[w]);
    blockS = [];
    blockW = [];
    const prev = out[out.length - 1];
    if (!sTexts.length && !ws.length) return;

    if (!sTexts.length) {
      const span = ws[ws.length - 1].end - ws[0].start;
      if (ws.length >= 3 && span >= ADLIB_SECONDS) {
        out.push(...ws.map((w) => ({ ...w })));
      } else if (prev) {
        prev.end = Math.max(prev.end, ws[ws.length - 1].end);
      } else {
        pendingStart = ws[0].start; // before the first anchor: the next word starts earlier
      }
      return;
    }

    if (ws.length) {
      out.push(...spread(sTexts, ws[0].start, ws[ws.length - 1].end));
      return;
    }

    // Script words with no audio between two anchors.
    const from = prev ? prev.end : 0;
    const to = nextStart ?? from + 0.3 * sTexts.length;
    const gap = to - from;
    if (gap >= 0.12 * sTexts.length) {
      out.push(...spread(sTexts, from, to));
    } else if (sTexts.length <= 3 && prev) {
      // A word or two Whisper merged into its neighbour: share the neighbour's time.
      const shared = spread([prev.text, ...sTexts], prev.start, Math.max(to, prev.end));
      out.pop();
      out.push(...shared);
    }
    // Longer runs with no time at all were not said (a title, a skipped sentence): dropped.
  };

  for (const op of ops) {
    if (op.kind === "pair" && op.sim > 0) {
      const w = whisper[op.w];
      flush(w.start);
      out.push({ text: S[op.s].text, start: pendingStart ?? w.start, end: w.end });
      pendingStart = null;
    } else if (op.kind === "pair") {
      blockS.push(op.s);
      blockW.push(op.w);
    } else if (op.kind === "script") {
      blockS.push(op.s);
    } else {
      blockW.push(op.w);
    }
  }
  flush(null);

  // Times always grow and never overlap.
  for (let k = 0; k < out.length; k++) {
    const w = out[k];
    if (k > 0) w.start = Math.max(w.start, out[k - 1].start + 0.01);
    w.end = Math.max(w.end, w.start + 0.02);
    if (k > 0 && out[k - 1].end > w.start) out[k - 1].end = Math.max(out[k - 1].start + 0.01, w.start);
  }
  return { words: out, matched, total, applied: true };
}
