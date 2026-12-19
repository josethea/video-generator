import type { Silence, Word } from "./types";

/** Pure helpers on the silence map, shared by the pipeline and the scene splitter. */

const ENDS_CLAUSE = /[.!?…,;:]["»”)]?$/;

/**
 * Words never cover a silence: a word ending inside one ends where it starts, a word starting
 * inside one starts where it ends. Subtitles then appear and leave with the voice.
 */
export function snapWordsToSilences(words: Word[], silences: Silence[]): Word[] {
  if (!silences.length) return words;
  const out = words.map((w) => ({ ...w }));
  const moved = new Map<Word, "fwd" | "back">();
  let k = 0;
  for (const w of out) {
    while (k < silences.length && silences[k].end <= w.start) k++;
    // silences overlapping this word: from index k while silence.start < w.end
    for (let j = k; j < silences.length && silences[j].start < w.end; j++) {
      const s = silences[j];
      const inside = s.start <= w.start && s.end >= w.end;
      if (inside) {
        // Whisper put the whole word in a pause: a word ending a sentence or clause was said just
        // before it, any other word just after it (it opens the next phrase).
        const dur = Math.min(Math.max(w.end - w.start, 0.12), 0.35);
        if (ENDS_CLAUSE.test(w.text)) {
          w.end = s.start;
          w.start = s.start - dur;
          moved.set(w, "back");
        } else {
          w.start = s.end;
          w.end = s.end + dur;
          moved.set(w, "fwd");
        }
        break;
      }
      if (s.start > w.start && s.end >= w.end) w.end = Math.max(w.start + 0.05, s.start);
      else if (s.start <= w.start && s.end < w.end) w.start = Math.min(w.end - 0.05, s.end);
      // The pause sits inside the word (Whisper stretched it): a word ending a sentence or clause was
      // said before the pause; otherwise keep the longer spoken side.
      else if (ENDS_CLAUSE.test(w.text) || s.start - w.start >= w.end - s.end) w.end = Math.max(w.start + 0.05, s.start);
      else w.start = Math.min(w.end - 0.05, s.end);
    }
  }
  // A word moved out of a pause may now overlap its neighbour: a word moved forward pushes the next
  // one, otherwise the earlier word is trimmed. Times always grow.
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1];
    const b = out[i];
    if (b.start >= a.end) continue;
    if (moved.get(a) !== "fwd") a.end = Math.max(a.start + 0.05, b.start);
    if (a.end > b.start) b.start = a.end;
    b.end = Math.max(b.end, b.start + 0.05);
  }
  return out;
}

/** The silence lying between word i-1 and word i (around the gap Whisper left), if any. */
export function silenceBetween(words: Word[], i: number, silences: Silence[]): Silence | null {
  if (i <= 0 || i >= words.length || !silences.length) return null;
  const a = words[i - 1];
  const b = words[i];
  // Whisper's boundary between the two words can be off by a few hundred ms: look a bit around it.
  const from = Math.min(a.end, b.start) - 0.35;
  const to = Math.max(a.end, b.start) + 0.35;
  let best: Silence | null = null;
  for (const s of silences) {
    if (s.end <= from) continue;
    if (s.start >= to) break;
    // must not swallow the middle of either word
    if (s.start < (a.start + a.end) / 2 || s.end > (b.start + b.end) / 2) continue;
    if (!best || s.end - s.start > best.end - best.start) best = s;
  }
  return best;
}

/** Pause length before word i (0 if none). */
export function pauseBefore(words: Word[], i: number, silences: Silence[]) {
  const s = silenceBetween(words, i, silences);
  return s ? s.end - s.start : 0;
}

/**
 * Where to cut before word i: inside the silence, just before the voice comes back (≤ 0.25 s before
 * the next word, never before the middle of the pause). Without a silence, the middle of the gap.
 */
export function cutTime(words: Word[], i: number, silences: Silence[]) {
  if (i <= 0) return 0;
  const s = silenceBetween(words, i, silences);
  if (s) return Math.max((s.start + s.end) / 2, s.end - 0.25);
  return (words[i - 1].end + words[i].start) / 2;
}
