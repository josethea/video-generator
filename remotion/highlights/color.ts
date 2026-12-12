// Small color helpers for palette values (#rgb, #rgba, #rrggbb, #rrggbbaa, rgb()/rgba()).

export type RGBA = [number, number, number, number];

export function parseColor(input: string | undefined, fallback: RGBA = [0, 0, 0, 1]): RGBA {
  if (!input) return fallback;
  const s = input.trim();
  if (s.startsWith("#")) {
    let hex = s.slice(1);
    if (hex.length === 3 || hex.length === 4) hex = hex.split("").map((x) => x + x).join("");
    if (hex.length !== 6 && hex.length !== 8) return fallback;
    const n = (i: number) => parseInt(hex.slice(i, i + 2), 16);
    const out: RGBA = [n(0), n(2), n(4), hex.length === 8 ? n(6) / 255 : 1];
    return out.some((v) => Number.isNaN(v)) ? fallback : out;
  }
  const m = s.match(/^rgba?\(([^)]+)\)$/i);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    if (p.length >= 3 && p.slice(0, 3).every((v) => !Number.isNaN(v))) {
      return [p[0], p[1], p[2], p.length > 3 && !Number.isNaN(p[3]) ? p[3] : 1];
    }
  }
  return fallback;
}

/** CSS rgba() string with alpha = given alpha (ignores the color's own alpha). */
export function withAlpha(color: string, alpha: number): string {
  const [r, g, b] = parseColor(color);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

/** Multiply the color's own alpha by `k`. */
export function scaleAlpha(color: string, k: number): string {
  const [r, g, b, a] = parseColor(color);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a * k)).toFixed(3)})`;
}

export function alphaOf(color: string): number {
  return parseColor(color)[3];
}

export function luminance(color: string): number {
  const [r, g, b] = parseColor(color).map((v, i) => (i < 3 ? v / 255 : v));
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Readable text color to draw on top of `bg`. */
export function onColor(bg: string): string {
  return luminance(bg) > 0.4 ? "#0b0b0b" : "#ffffff";
}
