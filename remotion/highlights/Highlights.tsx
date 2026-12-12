// "Textos destacados": one Sequence per highlight, placed by position, animated by template.
import React, { useMemo } from "react";
import { AbsoluteFill, Easing, Sequence, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { Highlight, HighlightPosition, Look, SubtitleStyle } from "../../lib/types";
import { KIND_COMPONENTS } from "./kinds";
import { HlProvider, neonFlicker, sp, type Align, type HlContext } from "./primitives";
import { makeTheme, type Theme } from "./theme";

const MARGIN = 90;
const SUBTITLE_LIFT = 220;
const LETTERBOX = 130;

type Placement = {
  justify: "flex-start" | "center" | "flex-end";
  alignItems: "flex-start" | "center" | "flex-end";
  align: Align;
  maxWidth: number;
  padding: string;
};

function placementFor(pos: HighlightPosition, subtitles: SubtitleStyle | undefined, letterbox: boolean): Placement {
  const v = pos.startsWith("top") ? "top" : pos.startsWith("bottom") ? "bottom" : "middle";
  const hz: Align = pos.endsWith("left") ? "left" : pos.endsWith("right") ? "right" : "center";
  const subsOn = subtitles && subtitles.preset !== "none";
  const edge = letterbox ? LETTERBOX + 40 : MARGIN;
  const top = Math.max(edge, subsOn && subtitles.position === "top" ? MARGIN + SUBTITLE_LIFT : 0);
  const bottom = Math.max(edge, subsOn && subtitles.position === "bottom" ? MARGIN + SUBTITLE_LIFT : 0);
  const side = hz === "center" ? MARGIN : MARGIN + 10;
  return {
    justify: v === "top" ? "flex-start" : v === "bottom" ? "flex-end" : "center",
    alignItems: hz === "left" ? "flex-start" : hz === "right" ? "flex-end" : "center",
    align: hz,
    maxWidth: hz === "center" ? 1500 : 1100,
    // Middle row: stay vertically centered on the frame but never collide with subtitles.
    padding: `${v === "middle" ? Math.min(top, 200) : top}px ${side}px ${v === "middle" ? Math.min(bottom, 200) : bottom}px`,
  };
}

/** Entrance/exit transform of the whole block, per template. */
function wrapperStyle(c: HlContext, exitFrames: number): React.CSSProperties {
  const { frame, dur, theme: t, align } = c;
  const exitLen = Math.max(3, Math.min(exitFrames, Math.floor(dur / 3)));
  const x = interpolate(frame, [dur - exitLen, dur], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.in(Easing.cubic),
  });
  const dir = align === "right" ? 1 : -1;
  const e = sp(c, 0);
  switch (t.id) {
    case "noticias": {
      const hidden = `${(x * 100).toFixed(2)}%`;
      return { clipPath: align === "right" ? `inset(-5% ${hidden} -5% 0)` : `inset(-5% 0 -5% ${hidden})` };
    }
    case "deportivo":
      return {
        opacity: Math.min(1, e * 2.5) * (1 - x),
        transform: `translateX(${(1 - e) * dir * 140 - x * dir * 90}px)`,
      };
    case "elegante": {
      const inP = interpolate(frame, [0, 22], [0, 1], { extrapolateRight: "clamp", easing: Easing.out(Easing.quad) });
      return { opacity: inP * (1 - x), transform: `translateY(${(1 - inP) * 14}px)` };
    }
    case "neon": {
      const out = dur - frame;
      const flick = out <= exitLen ? neonFlicker(out) * (out / exitLen) : 1;
      return { opacity: neonFlicker(frame) * flick };
    }
    case "minimal":
      return {
        opacity: Math.min(1, e * 1.5) * (1 - x),
        transform: `translateY(${(1 - e) * 26 - x * 12}px)`,
        filter: e < 0.98 || x > 0 ? `blur(${((1 - e) * 8 + x * 6).toFixed(2)}px)` : undefined,
      };
    case "documental":
    default:
      return {
        opacity: Math.min(1, e * 2) * (1 - x),
        transform: `translateY(${(1 - e) * 22 - x * 14}px)`,
      };
  }
}

const HighlightItem: React.FC<{ h: Highlight; theme: Theme; dur: number; placement: Placement }> = ({ h, theme, dur, placement }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const Kind = KIND_COMPONENTS[h.kind] ?? KIND_COMPONENTS.phrase;
  const ctx: HlContext = { h, theme, frame, fps, dur, align: placement.align, maxWidth: placement.maxWidth };
  return (
    <AbsoluteFill
      style={{
        justifyContent: placement.justify,
        alignItems: placement.alignItems,
        padding: placement.padding,
        pointerEvents: "none",
      }}
    >
      <div style={{ maxWidth: placement.maxWidth, display: "flex", ...wrapperStyle(ctx, theme.exitFrames) }}>
        <HlProvider value={ctx}>
          <Kind />
        </HlProvider>
      </div>
    </AbsoluteFill>
  );
};

export const Highlights: React.FC<{ highlights: Highlight[]; look: Look; subtitles?: SubtitleStyle }> = ({
  highlights,
  look,
  subtitles,
}) => {
  const { fps } = useVideoConfig();
  const theme = useMemo(() => makeTheme(look), [look]);
  const valid = highlights.filter(
    (h) => h && typeof h.text === "string" && Number.isFinite(h.start) && Number.isFinite(h.end) && h.end > h.start,
  );
  if (!valid.length) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {valid.map((h, i) => {
        const from = Math.max(0, Math.round(h.start * fps));
        const dur = Math.max(12, Math.round(h.end * fps) - from);
        return (
          <Sequence key={h.id ?? i} from={from} durationInFrames={dur} name={`Rótulo: ${h.kind}`} layout="none">
            <HighlightItem h={h} theme={theme} dur={dur} placement={placementFor(h.position ?? "center", subtitles, look.letterbox)} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
