// Theme-aware building blocks shared by every highlight kind.
import React, { createContext, useContext } from "react";
import { Easing, interpolate, spring, type SpringConfig } from "remotion";
import type { Highlight } from "../../lib/types";
import { alphaOf, onColor, scaleAlpha, withAlpha } from "./color";
import type { Theme } from "./theme";

export type Align = "left" | "center" | "right";

export type HlContext = {
  h: Highlight;
  theme: Theme;
  /** Local frame inside the highlight's Sequence. */
  frame: number;
  fps: number;
  /** Duration of the highlight in frames. */
  dur: number;
  align: Align;
  /** Max width in px available for the whole block (panel included). */
  maxWidth: number;
};

const Ctx = createContext<HlContext | null>(null);
export const HlProvider = Ctx.Provider;

export function useHl(): HlContext {
  const c = useContext(Ctx);
  if (!c) throw new Error("useHl outside of a highlight");
  return c;
}

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Spring starting `delay` frames (scaled by the template tempo) after the highlight starts. */
export function sp(c: HlContext, delay = 0, cfg?: Partial<SpringConfig>): number {
  return spring({
    frame: c.frame - delay * c.theme.tempo,
    fps: c.fps,
    config: { ...c.theme.spring, ...cfg },
  });
}

/** Eased 0→1 ramp starting at `delay` lasting `len` frames (both scaled by tempo). */
export function ramp(c: HlContext, delay: number, len: number, easing = Easing.out(Easing.cubic)): number {
  const d = delay * c.theme.tempo;
  return interpolate(c.frame, [d, d + Math.max(1, len * c.theme.tempo)], [0, 1], { ...CLAMP, easing });
}

export const flexAlign = (a: Align) => (a === "left" ? "flex-start" : a === "right" ? "flex-end" : "center");

/** Text inset that hides the part not yet revealed, from the reading side. */
export function clipReveal(p: number, align: Align): string | undefined {
  // Fully revealed: no clip at all so italics, glows and shadows can overhang.
  if (p >= 0.995) return undefined;
  const hidden = ((1 - Math.max(0, p)) * 100).toFixed(2);
  if (align === "right") return `inset(-40% -80px -40% calc(${hidden}% - 80px))`;
  return `inset(-40% calc(${hidden}% - 80px) -40% -80px)`;
}

const NEON_FLICKER = [0, 0.9, 0.15, 0.2, 1, 0.45, 1, 1, 0.7, 1];
export function neonFlicker(frame: number): number {
  if (frame < 0) return 0;
  return frame < NEON_FLICKER.length ? NEON_FLICKER[frame] : 1;
}

// ---------- Frame (panel behind the whole highlight) ----------

export const Frame: React.FC<{
  children: React.ReactNode;
  padding?: string;
  style?: React.CSSProperties;
}> = ({ children, padding, style }) => {
  const c = useHl();
  const t = c.theme;
  const fromLeft = c.align !== "right";
  const e = sp(c, 0);
  let bg: React.ReactNode = null;
  let pad = padding ?? "30px 46px 32px 54px";
  let frameStyle: React.CSSProperties = {};

  switch (t.id) {
    case "documental": {
      bg = (
        <>
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: t.panel,
              borderRadius: t.radius,
              clipPath: clipReveal(e, fromLeft ? "left" : "right"),
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              [fromLeft ? "left" : "right"]: 0,
              width: 10,
              background: t.primary,
              borderRadius: 2,
              transform: `scaleY(${sp(c, 0, { damping: 20, stiffness: 180 })})`,
              transformOrigin: "top",
            }}
          />
        </>
      );
      if (!fromLeft) pad = padding ?? "30px 54px 32px 46px";
      break;
    }
    case "noticias": {
      const w = interpolate(c.frame, [0, 8], [0, 1], { ...CLAMP, easing: Easing.inOut(Easing.quad) });
      const hidden = `${((1 - w) * 100).toFixed(2)}%`;
      frameStyle = w >= 1 ? {} : { clipPath: fromLeft ? `inset(0 ${hidden} 0 0)` : `inset(0 0 0 ${hidden})` };
      bg = (
        <>
          <div style={{ position: "absolute", inset: 0, background: t.panelSolid }} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 8, background: t.secondary }} />
          <div
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              [fromLeft ? "left" : "right"]: 0,
              width: 14,
              background: t.primary,
            }}
          />
        </>
      );
      pad = padding ?? (fromLeft ? "22px 40px 30px 44px" : "22px 44px 30px 40px");
      break;
    }
    case "deportivo": {
      bg = (
        <div
          style={{
            position: "absolute",
            inset: 0,
            transform: `skewX(${t.skew}deg) scaleX(${e})`,
            transformOrigin: fromLeft ? "left" : "right",
            background: t.panel,
            overflow: "hidden",
            boxShadow: `8px 8px 0 ${withAlpha(t.primary, 0.9)}`,
          }}
        >
          <div
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              right: fromLeft ? 0 : undefined,
              left: fromLeft ? undefined : 0,
              width: "38%",
              backgroundImage: `repeating-linear-gradient(115deg, ${withAlpha(t.primary, 0.16)} 0 12px, transparent 12px 26px)`,
              maskImage: `linear-gradient(${fromLeft ? "to left" : "to right"}, #000, transparent)`,
              WebkitMaskImage: `linear-gradient(${fromLeft ? "to left" : "to right"}, #000, transparent)`,
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              [fromLeft ? "left" : "right"]: 0,
              width: 18,
              background: t.primary,
            }}
          />
        </div>
      );
      pad = padding ?? "26px 64px 30px 64px";
      break;
    }
    case "elegante": {
      const l = ramp(c, 4, 26, Easing.inOut(Easing.cubic));
      const a = Math.min(0.6, Math.max(0.35, alphaOf(t.panel)));
      const origin = fromLeft ? (c.align === "center" ? "center" : "left") : "right";
      const line = (pos: "top" | "bottom"): React.ReactNode => (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            [pos]: 0,
            height: t.line,
            background:
              c.align === "center"
                ? `linear-gradient(90deg, transparent, ${t.primary} 20%, ${t.primary} 80%, transparent)`
                : `linear-gradient(${fromLeft ? "90deg" : "270deg"}, ${t.primary} 60%, transparent)`,
            transform: `scaleX(${l})`,
            transformOrigin: origin,
          }}
        />
      );
      bg = (
        <>
          <div
            style={{
              position: "absolute",
              inset: "-30% -18%",
              background: `radial-gradient(ellipse at center, ${withAlpha(t.panel, a)} 0%, ${withAlpha(t.panel, a * 0.55)} 45%, transparent 72%)`,
              opacity: ramp(c, 0, 20),
            }}
          />
          {line("top")}
          {line("bottom")}
        </>
      );
      pad = padding ?? "30px 12px 32px 12px";
      break;
    }
    case "neon": {
      const f = neonFlicker(c.frame);
      bg = (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: scaleAlpha(t.panel, 1.1),
            borderRadius: t.radius,
            border: `3px solid ${t.primary}`,
            boxShadow: `0 0 16px ${t.primary}, 0 0 46px ${withAlpha(t.primary, 0.45)}, inset 0 0 24px ${withAlpha(t.primary, 0.35)}`,
            opacity: f,
          }}
        />
      );
      pad = padding ?? "30px 52px 34px 52px";
      break;
    }
    case "minimal":
      pad = padding ?? "0";
      break;
  }

  return (
    <div style={{ position: "relative", maxWidth: c.maxWidth, ...frameStyle, ...style }}>
      {bg}
      <div
        style={{
          position: "relative",
          padding: pad,
          display: "flex",
          flexDirection: "column",
          alignItems: flexAlign(c.align),
          textAlign: c.align,
        }}
      >
        {children}
      </div>
    </div>
  );
};

/** Inner width available for text inside a Frame. */
export function contentWidth(c: HlContext): number {
  return c.maxWidth - (c.theme.id === "minimal" ? 10 : c.theme.id === "elegante" ? 40 : 130);
}

// ---------- Text ----------

export const Title: React.FC<{
  children: React.ReactNode;
  size: number;
  color?: string;
  /** noticias draws titles inside a primary box; pass false to opt out. */
  boxed?: boolean;
  style?: React.CSSProperties;
}> = ({ children, size, color, boxed = true, style }) => {
  const c = useHl();
  const t = c.theme;
  const base: React.CSSProperties = {
    fontFamily: t.titleFont,
    fontWeight: t.titleWeight,
    fontSize: size,
    lineHeight: 1.06,
    color: color ?? t.text,
    textTransform: t.upper ? "uppercase" : "none",
    letterSpacing: `${t.titleSpacing}em`,
    textShadow: t.titleShadow,
    fontStyle: t.titleItalic ? "italic" : "normal",
    overflowWrap: "anywhere",
    maxWidth: "100%",
  };
  if (t.id === "noticias" && boxed) {
    return (
      <div
        style={{
          ...base,
          color: color && color !== t.text ? color : t.onPrimary,
          background: color && color !== t.text ? "transparent" : t.primary,
          padding: "0.04em 0.24em 0.02em",
          alignSelf: flexAlign(c.align),
          ...style,
        }}
      >
        {children}
      </div>
    );
  }
  return <div style={{ ...base, ...style }}>{children}</div>;
};

export const Sub: React.FC<{
  children: React.ReactNode;
  size?: number;
  color?: string;
  style?: React.CSSProperties;
}> = ({ children, size = 36, color, style }) => {
  const c = useHl();
  const t = c.theme;
  const extra: React.CSSProperties =
    t.id === "noticias"
      ? {
          borderLeft: c.align === "right" ? undefined : `8px solid ${t.secondary}`,
          borderRight: c.align === "right" ? `8px solid ${t.secondary}` : undefined,
          padding: "0 0.45em",
        }
      : {};
  return (
    <div
      style={{
        fontFamily: t.bodyFont,
        fontWeight: t.bodyWeight,
        fontSize: t.bodyUpper ? size * 0.72 : size,
        lineHeight: 1.25,
        color: color ?? withAlpha(t.text, 0.9),
        letterSpacing: `${t.bodySpacing}em`,
        textTransform: t.bodyUpper ? "uppercase" : "none",
        textShadow: t.bodyShadow,
        overflowWrap: "anywhere",
        maxWidth: "100%",
        ...extra,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/** Accent line that sweeps in from the reading side. */
export const AccentLine: React.FC<{ progress: number; width: number | string; color?: string; style?: React.CSSProperties }> = ({
  progress,
  width,
  color,
  style,
}) => {
  const c = useHl();
  const t = c.theme;
  const col = color ?? t.primary;
  return (
    <div
      style={{
        width,
        maxWidth: "100%",
        height: t.line,
        background:
          t.id === "elegante" && c.align === "center"
            ? `linear-gradient(90deg, transparent, ${col} 25%, ${col} 75%, transparent)`
            : col,
        borderRadius: t.id === "minimal" || t.id === "neon" ? t.line : 0,
        transform: `${t.skew ? `skewX(${t.skew * 2}deg) ` : ""}scaleX(${Math.max(0, progress)})`,
        transformOrigin: c.align === "right" ? "right" : c.align === "center" ? "center" : "left",
        boxShadow: t.id === "neon" ? `0 0 10px ${col}, 0 0 24px ${col}` : undefined,
        alignSelf: flexAlign(c.align),
        ...style,
      }}
    />
  );
};

/** Small tag (years, "VS", list numbers…). */
export const Chip: React.FC<{ children: React.ReactNode; size?: number; color?: string; style?: React.CSSProperties }> = ({
  children,
  size = 30,
  color,
  style,
}) => {
  const c = useHl();
  const t = c.theme;
  const col = color ?? t.secondary;
  const base: React.CSSProperties = {
    fontFamily: t.bodyFont,
    fontWeight: 800,
    fontSize: size,
    lineHeight: 1,
    padding: "0.3em 0.6em",
    whiteSpace: "nowrap",
    letterSpacing: t.id === "elegante" ? "0.2em" : "0.02em",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  };
  let look: React.CSSProperties;
  switch (t.id) {
    case "elegante":
      look = { color: col, border: `1.5px solid ${col}`, fontWeight: 500, textShadow: t.bodyShadow };
      break;
    case "neon":
      look = {
        color: col,
        border: `2px solid ${col}`,
        borderRadius: 999,
        boxShadow: `0 0 10px ${col}, inset 0 0 8px ${withAlpha(col, 0.5)}`,
        textShadow: `0 0 8px ${col}`,
      };
      break;
    case "deportivo":
      look = { background: col, color: onColor(col), transform: `skewX(${t.skew}deg)`, fontStyle: "italic" };
      break;
    case "noticias":
      look = { background: col, color: onColor(col) };
      break;
    case "minimal":
      look = { background: col, color: onColor(col), borderRadius: 999, boxShadow: "0 4px 14px rgba(0,0,0,0.35)" };
      break;
    default:
      look = { background: col, color: onColor(col), borderRadius: 4 };
  }
  return <div style={{ ...base, ...look, ...style }}>{children}</div>;
};
