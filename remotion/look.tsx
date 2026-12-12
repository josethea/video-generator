// Channel "look": color grade (media only), vignette, letterbox, film grain and transition length.
import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { DEFAULT_LOOK, type ColorGrade, type Look } from "../lib/types";

/** Fill missing fields so old/partial looks never crash the composition. */
export function resolveLook(look?: Partial<Look> | null): Look {
  return {
    ...DEFAULT_LOOK,
    ...(look ?? {}),
    palette: { ...DEFAULT_LOOK.palette, ...(look?.palette ?? {}) },
  };
}

export function transitionFramesOf(look: Look): number {
  const n = Math.round(Number(look.transitionFrames));
  return Number.isFinite(n) ? Math.max(4, Math.min(30, n)) : DEFAULT_LOOK.transitionFrames;
}

type Tint = { color: string; blend: React.CSSProperties["mixBlendMode"]; opacity: number };
type Grade = { filter?: string; tints: Tint[] };

const GRADES: Record<ColorGrade, Grade> = {
  none: { tints: [] },
  warm: { filter: "sepia(0.25) saturate(1.15) hue-rotate(-8deg)", tints: [{ color: "#ff9a3c", blend: "soft-light", opacity: 0.18 }] },
  cool: { filter: "saturate(0.92) contrast(1.05) brightness(1.02)", tints: [{ color: "#2f6bff", blend: "soft-light", opacity: 0.32 }] },
  bw: { filter: "grayscale(1) contrast(1.1)", tints: [] },
  vintage: {
    filter: "sepia(0.4) saturate(0.85) contrast(0.92) brightness(1.04)",
    tints: [
      { color: "#2b2218", blend: "lighten", opacity: 0.85 },
      { color: "#ffcf8a", blend: "multiply", opacity: 0.12 },
    ],
  },
  vivid: { filter: "saturate(1.35) contrast(1.08)", tints: [] },
  "teal-orange": {
    filter: "contrast(1.1) saturate(1.15) sepia(0.12)",
    tints: [
      { color: "#00788a", blend: "soft-light", opacity: 0.38 },
      { color: "#ff8a3d", blend: "overlay", opacity: 0.1 },
    ],
  },
};

/** Wraps scene media with the color grade (filter + tint layers). Overlays stay outside. */
export const Graded: React.FC<{ grade: ColorGrade; children: React.ReactNode }> = ({ grade, children }) => {
  const g = GRADES[grade] ?? GRADES.none;
  if (!g.filter && !g.tints.length) return <>{children}</>;
  return (
    <AbsoluteFill style={{ filter: g.filter, isolation: "isolate" }}>
      {children}
      {g.tints.map((t, i) => (
        <AbsoluteFill key={i} style={{ backgroundColor: t.color, mixBlendMode: t.blend, opacity: t.opacity }} />
      ))}
    </AbsoluteFill>
  );
};

export const Vignette: React.FC = () => (
  <AbsoluteFill
    style={{
      background:
        "radial-gradient(ellipse 75% 70% at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.32) 80%, rgba(0,0,0,0.68) 100%)",
      pointerEvents: "none",
    }}
  />
);

export const LETTERBOX_BAR = 130;

export const Letterbox: React.FC = () => (
  <AbsoluteFill style={{ pointerEvents: "none" }}>
    <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: LETTERBOX_BAR, background: "#000" }} />
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: LETTERBOX_BAR, background: "#000" }} />
  </AbsoluteFill>
);

/**
 * Film grain: a half-resolution feTurbulence tile scaled up, with a new seed every 2 frames.
 * Kept small (960×540, 1 octave) so it stays cheap in the browser preview and headless Chrome.
 */
export const Grain: React.FC = () => {
  const frame = useCurrentFrame();
  const seed = Math.floor(frame / 2) % 97;
  const id = `grain-${seed}`;
  return (
    <AbsoluteFill style={{ pointerEvents: "none", opacity: 0.2, mixBlendMode: "overlay" }}>
      <svg width="100%" height="100%" viewBox="0 0 960 540" preserveAspectRatio="none">
        <filter id={id} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={seed} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
          <feComponentTransfer>
            <feFuncR type="linear" slope="1.8" intercept="-0.4" />
            <feFuncG type="linear" slope="1.8" intercept="-0.4" />
            <feFuncB type="linear" slope="1.8" intercept="-0.4" />
            <feFuncA type="linear" slope="0" intercept="1" />
          </feComponentTransfer>
        </filter>
        <rect width="960" height="540" filter={`url(#${id})`} />
      </svg>
    </AbsoluteFill>
  );
};
