// Pure helpers for the highlight overlays: number parsing/formatting, flags, emphasis matching, sizing.

// ---------- Numbers ----------

export type ParsedNumber = {
  prefix: string;
  value: number;
  suffix: string;
  decimals: number;
  /** Thousands separator found in the source ("" if none). */
  group: string;
  /** Decimal separator found in the source (defaults to ","). */
  decimal: string;
};

const NUM_RE = /^(\D*?)(\d{1,3}(?:[.,\u00a0\u202f ]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)([\s\S]*)$/;

/** "50 %", "10.994 m", "3,5 millones", "$200", "1,250,000", "-12,5 °C"… */
export function parseNumber(text: string): ParsedNumber | null {
  const m = text.trim().match(NUM_RE);
  if (!m) return null;
  const [, prefix, raw, suffix] = m;
  const seps = raw.replace(/\d/g, "");
  let group = "";
  let decimal = ",";
  let intPart = raw;
  let fracPart = "";
  if (seps.length > 0) {
    const last = seps[seps.length - 1];
    const lastIdx = raw.lastIndexOf(last);
    const tail = raw.slice(lastIdx + 1);
    const distinct = new Set(seps.split(""));
    const isDecimal =
      (last === "." || last === ",") &&
      (distinct.size > 1 // "1.234,5" → last one is decimal
        ? true
        : seps.length === 1 && tail.length !== 3); // "3,5" / "2.75" but not "10.994"
    if (isDecimal) {
      decimal = last;
      intPart = raw.slice(0, lastIdx);
      fracPart = tail;
      const g = intPart.replace(/\d/g, "");
      group = g ? g[0] : "";
    } else {
      group = seps[0];
      decimal = group === "." ? "," : ".";
    }
  }
  const intDigits = intPart.replace(/\D/g, "");
  const value = Number(intDigits + (fracPart ? "." + fracPart : ""));
  if (!Number.isFinite(value)) return null;
  // A leading "-" or "+" belongs to the number visually but we keep it in the prefix.
  return { prefix, value, suffix, decimals: fracPart.length, group, decimal };
}

export function formatNumber(v: number, p: Pick<ParsedNumber, "decimals" | "group" | "decimal">): string {
  const fixed = Math.abs(v).toFixed(p.decimals);
  const [i, f] = fixed.split(".");
  const grouped = p.group ? i.replace(/\B(?=(\d{3})+(?!\d))/g, p.group) : i;
  return (v < 0 ? "-" : "") + grouped + (f ? p.decimal + f : "");
}

// ---------- Flags ----------

/** "co" → 🇨🇴 (regional indicator symbols). */
export function flagEmoji(code?: string): string {
  const c = (code ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return "";
  return String.fromCodePoint(...c.split("").map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

// ---------- Emphasis ----------

export function normalizeToken(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

export function splitWords(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/** Boolean per word: true when the word belongs to one of the emphasis phrases (case/accents-insensitive). */
export function matchEmphasis(words: string[], emphasis: string[]): boolean[] {
  const norm = words.map(normalizeToken);
  const marks = words.map(() => false);
  for (const phrase of emphasis) {
    const target = splitWords(phrase).map(normalizeToken).filter(Boolean);
    if (!target.length) continue;
    for (let i = 0; i + target.length <= norm.length; i++) {
      let ok = true;
      for (let j = 0; j < target.length; j++) {
        if (norm[i + j] !== target[j]) {
          ok = false;
          break;
        }
      }
      if (ok) for (let j = 0; j < target.length; j++) marks[i + j] = true;
    }
  }
  return marks;
}

// ---------- Sizing ----------

/**
 * Font size so that `text` fits in `lines` lines of `width` px.
 * `cw` = average glyph width in em for the font (+ letter spacing).
 */
export function fitFont(
  text: string,
  opts: { max: number; min: number; width: number; lines?: number; cw: number },
): number {
  const len = Math.max(1, text.length);
  const lines = opts.lines ?? 1;
  // Longest word must fit on a line on its own.
  const longest = Math.max(1, ...splitWords(text).map((w) => w.length));
  const byLines = ((opts.width * lines) / (len * opts.cw)) * (lines > 1 ? 0.85 : 0.96);
  const byWord = (opts.width / (longest * opts.cw)) * 0.96;
  return Math.round(Math.max(opts.min, Math.min(opts.max, byLines, byWord)));
}
