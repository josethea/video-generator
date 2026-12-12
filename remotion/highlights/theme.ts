// Shared visual treatment of every highlight kind, derived from the project's Look.
import type { SpringConfig } from "remotion";
import type { FontName, HighlightTemplate, Look } from "../../lib/types";
import { fontFamilyFor } from "../fonts";
import { onColor, parseColor, withAlpha } from "./color";

export type EmphasisStyle = "underline" | "box" | "marker";

export type Theme = {
  id: HighlightTemplate;
  primary: string;
  secondary: string;
  text: string;
  panel: string;
  /** Panel color forced (almost) opaque, for bands/chips. */
  panelSolid: string;
  onPrimary: string;
  onSecondary: string;
  titleFont: string;
  bodyFont: string;
  quoteFont: string;
  /** Font of the big quotation marks. */
  markFont: string;
  /** Average glyph width (em) of the title font as used, for size fitting. */
  titleCw: number;
  bodyCw: number;
  upper: boolean;
  titleWeight: number;
  bodyWeight: number;
  titleSpacing: number;
  bodySpacing: number;
  bodyUpper: boolean;
  titleItalic: boolean;
  /** Panel skew in degrees (deportivo). */
  skew: number;
  /** Multiplier on animation delays (deportivo faster, elegante slower). */
  tempo: number;
  spring: Partial<SpringConfig>;
  exitFrames: number;
  titleShadow: string;
  bodyShadow: string;
  emphasis: EmphasisStyle;
  /** Thickness of accent lines. */
  line: number;
  radius: number;
};

const CONDENSED: FontName[] = ["Anton", "Bebas Neue", "Oswald"];

/** Average glyph width in em per font (lowercase, uppercase). */
const GLYPH: Record<FontName, [number, number]> = {
  Inter: [0.55, 0.68],
  Montserrat: [0.6, 0.74],
  Poppins: [0.6, 0.72],
  Anton: [0.44, 0.5],
  "Bebas Neue": [0.4, 0.4],
  Oswald: [0.46, 0.52],
  "Roboto Slab": [0.56, 0.68],
};

const glyph = (f: FontName, upper: boolean, spacing: number) => GLYPH[f][upper ? 1 : 0] + spacing;

export function makeTheme(look: Look): Theme {
  const { palette } = look;
  const primary = palette.primary || "#ffd60a";
  const secondary = palette.secondary || "#ff5a36";
  const text = palette.text || "#ffffff";
  const panel = palette.panel || "#0b0b0bcc";
  const [pr, pg, pb, pa] = parseColor(panel, [11, 11, 11, 0.8]);
  const panelSolid = `rgba(${pr},${pg},${pb},${Math.max(pa, 0.94)})`;
  const titleName: FontName = look.fontFamily ?? "Anton";
  const inter = fontFamilyFor("Inter");
  const slab = fontFamilyFor("Roboto Slab");

  const base: Theme = {
    id: look.template,
    primary,
    secondary,
    text,
    panel,
    panelSolid,
    onPrimary: onColor(primary),
    onSecondary: onColor(secondary),
    titleFont: fontFamilyFor(titleName),
    bodyFont: inter,
    quoteFont: inter,
    markFont: slab,
    titleCw: glyph(titleName, true, 0.01),
    bodyCw: glyph("Inter", false, 0),
    upper: true,
    titleWeight: 800,
    bodyWeight: 600,
    titleSpacing: 0.01,
    bodySpacing: 0,
    bodyUpper: false,
    titleItalic: false,
    skew: 0,
    tempo: 1,
    spring: { damping: 16, stiffness: 140, mass: 0.9 },
    exitFrames: 9,
    titleShadow: "0 2px 10px rgba(0,0,0,0.35)",
    bodyShadow: "0 1px 6px rgba(0,0,0,0.35)",
    emphasis: "underline",
    line: 8,
    radius: 4,
  };

  switch (look.template) {
    case "noticias": {
      const name: FontName = CONDENSED.includes(titleName) ? titleName : "Oswald";
      return {
        ...base,
        titleFont: fontFamilyFor(name),
        // +0.05: the primary box adds horizontal padding around titles.
        titleCw: glyph(name, true, 0.05),
        titleSpacing: 0,
        spring: { damping: 200, stiffness: 300 },
        exitFrames: 7,
        titleShadow: "none",
        bodyShadow: "none",
        emphasis: "box",
        radius: 0,
        line: 6,
      };
    }
    case "deportivo":
      return {
        ...base,
        titleItalic: true,
        skew: -8,
        tempo: 0.7,
        spring: { damping: 13, stiffness: 260, mass: 0.7 },
        exitFrames: 7,
        emphasis: "box",
        titleCw: glyph(titleName, true, 0.02),
        bodyWeight: 700,
        radius: 0,
        line: 10,
      };
    case "elegante":
      return {
        ...base,
        titleFont: slab,
        quoteFont: slab,
        titleCw: glyph("Roboto Slab", true, 0.12),
        titleWeight: 400,
        titleSpacing: 0.12,
        bodyWeight: 500,
        bodySpacing: 0.28,
        bodyUpper: true,
        bodyCw: glyph("Inter", true, 0.28),
        tempo: 1.5,
        spring: { damping: 200, stiffness: 70, mass: 1 },
        exitFrames: 16,
        titleShadow: "0 2px 18px rgba(0,0,0,0.65), 0 1px 3px rgba(0,0,0,0.5)",
        bodyShadow: "0 1px 10px rgba(0,0,0,0.7)",
        line: 2,
        radius: 0,
      };
    case "neon":
      return {
        ...base,
        titleSpacing: 0.04,
        titleCw: glyph(titleName, true, 0.04),
        spring: { damping: 18, stiffness: 120 },
        exitFrames: 10,
        titleShadow: `0 0 4px ${withAlpha("#ffffff", 0.7)}, 0 0 14px ${primary}, 0 0 34px ${primary}, 0 0 70px ${withAlpha(primary, 0.55)}`,
        bodyShadow: `0 0 10px ${withAlpha(secondary, 0.9)}, 0 0 24px ${withAlpha(secondary, 0.5)}`,
        emphasis: "underline",
        line: 5,
        radius: 16,
      };
    case "minimal":
      return {
        ...base,
        titleSpacing: -0.005,
        titleCw: glyph(titleName, true, 0),
        spring: { damping: 200, stiffness: 90 },
        exitFrames: 10,
        titleShadow: "0 4px 26px rgba(0,0,0,0.75), 0 2px 6px rgba(0,0,0,0.7)",
        bodyShadow: "0 2px 14px rgba(0,0,0,0.85), 0 1px 3px rgba(0,0,0,0.8)",
        emphasis: "marker",
        line: 6,
      };
    case "documental":
    default:
      return base;
  }
}
