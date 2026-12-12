// One component per highlight kind. They read everything from the highlight context (useHl).
import React from "react";
import { Easing, interpolate } from "remotion";
import type { HighlightKind } from "../../lib/types";
import { onColor, withAlpha } from "./color";
import {
  AccentLine,
  Chip,
  Frame,
  Sub,
  Title,
  clipReveal,
  contentWidth,
  flexAlign,
  ramp,
  sp,
  useHl,
  type HlContext,
} from "./primitives";
import { fitFont, flagEmoji, formatNumber, matchEmphasis, parseNumber, splitWords, type ParsedNumber } from "./utils";

const EMOJI_FONTS = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

/** Opacity + rise for a sub element appearing at `delay`. */
function rise(c: HlContext, delay: number, dist = 18): React.CSSProperties {
  const s = sp(c, delay);
  return { opacity: Math.min(1, s * 1.4), transform: `translateY(${(1 - s) * dist}px)` };
}

// ---------- Titular ----------

const Emph: React.FC<{ children: React.ReactNode; sweep: number }> = ({ children, sweep }) => {
  const c = useHl();
  const t = c.theme;
  const origin = c.align === "right" ? "right" : "left";
  let deco: React.ReactNode;
  if (t.emphasis === "box") {
    deco = (
      <span
        style={{
          position: "absolute",
          inset: "-0.02em -0.14em -0.04em",
          background: t.primary,
          transform: `${t.skew ? `skewX(${t.skew}deg) ` : ""}scaleX(${sweep})`,
          transformOrigin: origin,
          zIndex: -1,
        }}
      />
    );
  } else if (t.emphasis === "marker") {
    deco = (
      <span
        style={{
          position: "absolute",
          left: "-0.06em",
          right: "-0.06em",
          bottom: "0.04em",
          height: "0.32em",
          background: withAlpha(t.primary, 0.38),
          transform: `scaleX(${sweep})`,
          transformOrigin: origin,
          zIndex: -1,
        }}
      />
    );
  } else {
    deco = (
      <span
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: "-0.1em",
          height: Math.max(t.line, 3),
          background: t.primary,
          borderRadius: t.id === "neon" ? 4 : 0,
          boxShadow: t.id === "neon" ? `0 0 10px ${t.primary}` : undefined,
          transform: `scaleX(${sweep})`,
          transformOrigin: origin,
        }}
      />
    );
  }
  return (
    <span style={{ position: "relative", display: "inline-flex", columnGap: "0.26em", isolation: "isolate", zIndex: 0 }}>
      {deco}
      {children}
    </span>
  );
};

export const Headline: React.FC = () => {
  const c = useHl();
  const t = c.theme;
  const words = splitWords(c.h.text);
  const marks = matchEmphasis(words, c.h.emphasis ?? []);
  const size = fitFont(c.h.text, { max: 96, min: 44, width: contentWidth(c), lines: c.h.text.length > 34 ? 3 : 2, cw: t.titleCw });
  const step = Math.max(1, Math.min(3, 26 / Math.max(1, words.length)));
  const wordDelay = (i: number) => 4 + i * step;

  const groups: { emph: boolean; idx: number[] }[] = [];
  words.forEach((_, i) => {
    const last = groups[groups.length - 1];
    if (last && last.emph === marks[i] && marks[i]) last.idx.push(i);
    else groups.push({ emph: marks[i], idx: [i] });
  });

  const renderWord = (i: number, emph: boolean, onBox: boolean) => {
    const s = sp(c, wordDelay(i), { damping: 14, stiffness: 170 });
    const color = emph ? (onBox ? t.onPrimary : t.primary) : t.text;
    return (
      <span
        key={i}
        style={{
          display: "inline-block",
          opacity: Math.min(1, s * 1.5),
          transform: `translateY(${(1 - s) * 0.45}em)`,
          color,
          textShadow: emph && onBox ? "none" : t.id === "neon" && emph ? `0 0 6px ${t.primary}, 0 0 22px ${t.primary}` : undefined,
          fontStyle: t.id === "elegante" && emph ? "italic" : undefined,
        }}
      >
        {words[i]}
      </span>
    );
  };

  return (
    <Frame>
      <Title size={size} boxed={false} style={{ lineHeight: 1.12 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            columnGap: "0.26em",
            rowGap: "0.1em",
            justifyContent: flexAlign(c.align),
          }}
        >
          {groups.map((g, gi) => {
            if (!g.emph) return g.idx.map((i) => renderWord(i, false, false));
            const sweep = sp(c, wordDelay(g.idx[g.idx.length - 1]) + 3, { damping: 20, stiffness: 160 });
            const onBox = t.emphasis === "box" && sweep > 0.45;
            return (
              <Emph key={`e${gi}`} sweep={sweep}>
                {g.idx.map((i) => renderWord(i, true, onBox))}
              </Emph>
            );
          })}
        </div>
      </Title>
    </Frame>
  );
};

// ---------- Ficha de persona ----------

export const Profile: React.FC = () => {
  const c = useHl();
  const t = c.theme;
  const w = contentWidth(c) - (c.h.tag ? 220 : 0);
  const size = fitFont(c.h.text, { max: 92, min: 50, width: w, lines: 1, cw: t.titleCw });
  const nameP = sp(c, 3, { damping: 22, stiffness: 150 });
  const chip = sp(c, 12, { damping: 11, stiffness: 200 });
  return (
    <Frame>
      <div
        style={{
          display: "flex",
          flexDirection: c.align === "right" ? "row-reverse" : "row",
          alignItems: "center",
          gap: 22,
          maxWidth: "100%",
        }}
      >
        <div style={{ clipPath: clipReveal(nameP, c.align), transform: `translateX(${(1 - nameP) * (c.align === "right" ? 30 : -30)}px)` }}>
          <Title size={size}>{c.h.text}</Title>
        </div>
        {c.h.tag ? (
          <div style={{ transform: `scale(${chip})`, opacity: Math.min(1, chip * 2), flexShrink: 0 }}>
            <Chip size={30}>{c.h.tag}</Chip>
          </div>
        ) : null}
      </div>
      {c.h.secondaryText ? (
        <div style={{ ...rise(c, 9, 14), marginTop: t.id === "noticias" ? 10 : 8, maxWidth: "100%" }}>
          <Sub size={38}>{c.h.secondaryText}</Sub>
        </div>
      ) : null}
    </Frame>
  );
};

// ---------- Lugar ----------

const Pin: React.FC<{ size: number }> = ({ size }) => {
  const c = useHl();
  const t = c.theme;
  const drop = sp(c, 2, { damping: 9, stiffness: 160 });
  const settled = Math.max(0, c.frame - 16 * t.tempo);
  const cycle = (settled % 45) / 45;
  const ringOn = settled > 0;
  const circleStyle: React.CSSProperties =
    t.id === "neon"
      ? { background: "transparent", border: `3px solid ${t.primary}`, boxShadow: `0 0 14px ${t.primary}, inset 0 0 12px ${withAlpha(t.primary, 0.6)}` }
      : t.id === "elegante"
        ? { background: "transparent", border: `1.5px solid ${t.primary}` }
        : { background: t.primary, boxShadow: "0 6px 18px rgba(0,0,0,0.35)" };
  const iconColor = t.id === "neon" || t.id === "elegante" ? t.primary : t.onPrimary;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      {ringOn ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: "50%",
            border: `3px solid ${t.primary}`,
            transform: `scale(${1 + cycle * 0.7})`,
            opacity: (1 - cycle) * 0.8,
          }}
        />
      ) : null}
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: t.id === "noticias" || t.id === "deportivo" ? 0 : "50%",
          transform: `${t.skew ? `skewX(${t.skew}deg) ` : ""}scale(${drop})`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          ...circleStyle,
        }}
      >
        <svg
          viewBox="0 0 24 24"
          width={size * 0.56}
          height={size * 0.56}
          style={{ transform: `translateY(${(1 - drop) * -size * 0.4}px)`, overflow: "visible" }}
        >
          <path
            d="M12 22.5 C12 22.5 4.4 14.6 4.4 9.4 A7.6 7.6 0 0 1 19.6 9.4 C19.6 14.6 12 22.5 12 22.5 Z"
            fill={iconColor}
            style={{ filter: t.id === "neon" ? `drop-shadow(0 0 4px ${t.primary})` : undefined }}
          />
          <circle cx="12" cy="9.4" r="2.9" fill={t.id === "neon" || t.id === "elegante" ? "#000" : t.primary} />
        </svg>
      </div>
    </div>
  );
};

export const Place: React.FC = () => {
  const c = useHl();
  const t = c.theme;
  const flag = flagEmoji(c.h.countryCode);
  const pinSize = 104;
  const w = contentWidth(c) - pinSize - 30 - (flag ? 90 : 0);
  const size = fitFont(c.h.text, { max: 92, min: 48, width: w, lines: 1, cw: t.titleCw });
  const nameP = sp(c, 6, { damping: 22, stiffness: 150 });
  const flagP = sp(c, 12, { damping: 10, stiffness: 180 });
  return (
    <Frame>
      <div
        style={{
          display: "flex",
          flexDirection: c.align === "right" ? "row-reverse" : "row",
          alignItems: "center",
          gap: 30,
          maxWidth: "100%",
        }}
      >
        <Pin size={pinSize} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: c.align === "right" ? "flex-end" : "flex-start", minWidth: 0 }}>
          <div style={{ display: "flex", flexDirection: c.align === "right" ? "row-reverse" : "row", alignItems: "center", gap: 20 }}>
            <div style={{ clipPath: clipReveal(nameP, c.align === "right" ? "right" : "left") }}>
              <Title size={size}>{c.h.text}</Title>
            </div>
            {flag ? (
              <span
                style={{
                  fontFamily: EMOJI_FONTS,
                  fontSize: Math.round(size * 0.72),
                  lineHeight: 1,
                  transform: `scale(${flagP}) rotate(${(1 - flagP) * -25}deg)`,
                  display: "inline-block",
                  filter: "drop-shadow(0 3px 8px rgba(0,0,0,0.45))",
                }}
              >
                {flag}
              </span>
            ) : null}
          </div>
          {c.h.secondaryText ? (
            <div style={{ ...rise(c, 12, 12), marginTop: 6, textAlign: c.align === "right" ? "right" : "left" }}>
              <Sub size={36}>{c.h.secondaryText}</Sub>
            </div>
          ) : null}
        </div>
      </div>
    </Frame>
  );
};

// ---------- Cifra ----------

const SYMBOL_RE = /^[\s%‰°ºª€$£¥+×x*]*$/;

const CountUp: React.FC<{ parsed: ParsedNumber; progress: number; size: number; color?: string }> = ({ parsed, progress, size, color }) => {
  const sym = (s: string) => SYMBOL_RE.test(s);
  const value = parsed.value * progress;
  const shown = formatNumber(progress >= 1 ? parsed.value : value, parsed);
  const side = (s: string, side: "pre" | "suf") => {
    if (!s.trim()) return null;
    const small = !sym(s);
    return (
      <span
        style={{
          fontSize: small ? "0.46em" : "0.8em",
          marginLeft: side === "suf" ? (small || s.startsWith(" ") ? "0.18em" : "0.04em") : 0,
          marginRight: side === "pre" ? "0.08em" : 0,
          alignSelf: small ? "baseline" : undefined,
          textTransform: "none",
        }}
      >
        {s.trim()}
      </span>
    );
  };
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        fontSize: size,
        fontVariantNumeric: "tabular-nums",
        color,
        whiteSpace: "nowrap",
      }}
    >
      {side(parsed.prefix, "pre")}
      <span>{shown}</span>
      {side(parsed.suffix, "suf")}
    </span>
  );
};

/** Characters the number occupies visually (small unit words count less). */
function numberLength(text: string): string {
  const p = parseNumber(text);
  if (!p) return text;
  const smallLen = (s: string) => (SYMBOL_RE.test(s) ? s.trim().length : Math.ceil(s.trim().length * 0.5));
  return "0".repeat(formatNumber(p.value, p).length + smallLen(p.prefix) + smallLen(p.suffix));
}

function countProgress(c: HlContext, delay: number): number {
  // Absolute duration (not scaled by tempo) so the figure is readable early even in slow templates.
  const len = Math.min(42, Math.max(14, c.dur * 0.4));
  return ramp(c, delay, len / c.theme.tempo, Easing.out(Easing.cubic));
}

export const NumberKind: React.FC = () => {
  const c = useHl();
  const t = c.theme;
  const parsed = parseNumber(c.h.text);
  const size = fitFont(numberLength(c.h.text), { max: 180, min: 80, width: contentWidth(c), lines: 1, cw: Math.max(0.5, t.titleCw) });
  const pop = sp(c, 2, { damping: 11, stiffness: 150 });
  const line = sp(c, 10, { damping: 22, stiffness: 120 });
  return (
    <Frame>
      <div style={{ transform: `scale(${0.75 + 0.25 * pop})`, opacity: Math.min(1, pop * 2), transformOrigin: c.align }}>
        <Title size={size} style={{ lineHeight: 1 }}>
          {parsed ? <CountUp parsed={parsed} progress={countProgress(c, 3)} size={size} /> : c.h.text}
        </Title>
      </div>
      <AccentLine progress={line} width={Math.min(contentWidth(c), size * 2.2)} style={{ marginTop: 14 }} />
      {c.h.secondaryText ? (
        <div style={{ ...rise(c, 14), marginTop: 14 }}>
          <Sub size={40}>{c.h.secondaryText}</Sub>
        </div>
      ) : null}
    </Frame>
  );
};

// ---------- Fecha ----------

export const DateKind: React.FC = () => {
  const c = useHl();
  const t = c.theme;
  const size = fitFont(c.h.text, {
    max: c.h.text.length > 14 ? 116 : 140,
    min: 60,
    width: contentWidth(c),
    lines: c.h.text.length > 16 ? 2 : 1,
    cw: t.titleCw * 1.08,
  });
  const up = sp(c, 2, { damping: 18, stiffness: 140 });
  const sweep = ramp(c, 9, 16, Easing.inOut(Easing.cubic));
  const settled = up > 0.995;
  return (
    <Frame>
      <div style={{ overflow: settled ? "visible" : "hidden", padding: "0.06em 0.25em 0.02em", margin: "0 -0.25em" }}>
        <div style={{ transform: `translateY(${(1 - up) * 105}%)` }}>
          <Title size={size} style={{ lineHeight: 1.02 }}>
            {c.h.text}
          </Title>
        </div>
      </div>
      <AccentLine progress={sweep} width="100%" style={{ marginTop: 12, minWidth: Math.min(size * 3, contentWidth(c)) }} />
      {c.h.secondaryText ? (
        <div style={{ ...rise(c, 16), marginTop: 14 }}>
          <Sub size={40}>{c.h.secondaryText}</Sub>
        </div>
      ) : null}
    </Frame>
  );
};

// ---------- Línea temporal ----------

export const Timeline: React.FC = () => {
  const c = useHl();
  const t = c.theme;
  const text = c.h.text;
  const size = fitFont(text, { max: 150, min: 64, width: contentWidth(c), lines: 1, cw: t.titleCw });
  const perChar = Math.max(1.5, Math.min(4, 18 / Math.max(1, text.length)));
  const typeStart = 6;
  const typed = Math.floor(interpolate(c.frame, [typeStart * t.tempo, (typeStart + text.length * perChar) * t.tempo], [0, text.length], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  }));
  const doneAt = (typeStart + text.length * perChar) * t.tempo;
  const cursorOn = c.frame < doneAt + 18 && Math.floor(c.frame / 8) % 2 === 0;
  const lineP = ramp(c, 0, 18, Easing.inOut(Easing.cubic));
  const dot = sp(c, 4, { damping: 9, stiffness: 200 });
  const pulse = Math.max(0, c.frame - 14) / 36;
  const ring = pulse % 1;
  const lineWidth = Math.min(contentWidth(c), Math.max(520, size * text.length * t.titleCw + 160));
  const dotLeft = c.align === "left" ? 24 : c.align === "right" ? lineWidth - 24 : lineWidth / 2;
  const dotSize = 26;
  const hidden = text.slice(typed);

  return (
    <Frame>
      <Title size={size} style={{ lineHeight: 1, whiteSpace: "pre" }}>
        <span>{text.slice(0, typed)}</span>
        <span style={{ position: "relative", display: "inline-block", width: 0, height: "1em" }}>
          <span
            style={{
              position: "absolute",
              left: "0.04em",
              top: "0.1em",
              width: Math.max(4, size * 0.06),
              height: "0.82em",
              background: t.primary,
              opacity: cursorOn ? 1 : 0,
            }}
          />
        </span>
        <span style={{ opacity: 0 }}>{hidden}</span>
      </Title>
      <div style={{ position: "relative", width: lineWidth, maxWidth: "100%", height: 40, marginTop: 14 }}>
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 20 - t.line / 2,
            height: Math.max(3, t.line / 1.5),
            background: `linear-gradient(90deg, transparent, ${withAlpha(t.text, 0.85)} 12%, ${withAlpha(t.text, 0.85)} 88%, transparent)`,
            transform: `scaleX(${lineP})`,
            transformOrigin: c.align === "right" ? "right" : c.align === "center" ? "center" : "left",
            boxShadow: t.id === "neon" ? `0 0 10px ${t.secondary}` : "0 1px 6px rgba(0,0,0,0.4)",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: dotLeft - dotSize / 2,
            top: 20 - dotSize / 2,
            width: dotSize,
            height: dotSize,
            borderRadius: "50%",
            border: `3px solid ${t.primary}`,
            transform: `scale(${1 + ring * 1.4})`,
            opacity: c.frame > 14 ? (1 - ring) * 0.8 : 0,
          }}
        />
        <div
          style={{
            position: "absolute",
            left: dotLeft - dotSize / 2,
            top: 20 - dotSize / 2,
            width: dotSize,
            height: dotSize,
            borderRadius: t.id === "noticias" || t.id === "deportivo" ? 3 : "50%",
            background: t.primary,
            border: `4px solid ${t.id === "minimal" || t.id === "elegante" ? t.text : t.panelSolid}`,
            boxShadow: t.id === "neon" ? `0 0 12px ${t.primary}, 0 0 26px ${t.primary}` : "0 2px 8px rgba(0,0,0,0.4)",
            transform: `scale(${dot * (1 + 0.1 * Math.sin(c.frame / 5))})`,
          }}
        />
      </div>
      {c.h.secondaryText ? (
        <div style={{ ...rise(c, Math.min(22, typeStart + text.length * perChar - 2)), marginTop: 10 }}>
          <Sub size={40}>{c.h.secondaryText}</Sub>
        </div>
      ) : null}
    </Frame>
  );
};


// ---------- Comparación ----------

export const Compare: React.FC = () => {
  const c = useHl();
  const t = c.theme;
  const items = (c.h.items ?? []).filter((i) => i.label || i.value).slice(0, 2);
  if (items.length < 2) return <Headline />;
  const colW = Math.max(240, Math.min(560, (contentWidth(c) - 150) / 2));
  const valueSize = Math.min(
    ...items.map((it) => fitFont(numberLength(it.value || it.label), { max: 110, min: 48, width: colW, lines: 1, cw: Math.max(0.5, t.titleCw) })),
  );
  const vs = sp(c, 5, { damping: 10, stiffness: 190 });
  const colors = [t.primary, t.secondary];
  const col = (i: number) => {
    const it = items[i];
    const enter = sp(c, i * 4, { damping: 18, stiffness: 150 });
    const pop = sp(c, 9 + i * 6, { damping: 9, stiffness: 170 });
    const parsed = it.value ? parseNumber(it.value) : null;
    const dir = i === 0 ? -1 : 1;
    return (
      <div
        style={{
          minWidth: 220,
          maxWidth: colW,
          display: "flex",
          flexDirection: "column",
          alignItems: i === 0 ? "flex-end" : "flex-start",
          textAlign: i === 0 ? "right" : "left",
          transform: `translateX(${(1 - enter) * dir * 60}px)`,
          opacity: Math.min(1, enter * 1.6),
          gap: 4,
        }}
      >
        <Sub size={32} style={{ fontWeight: 700, letterSpacing: t.id === "elegante" ? "0.28em" : "0.06em", textTransform: "uppercase" }}>
          {it.label}
        </Sub>
        {it.value ? (
          <div style={{ transform: `scale(${pop})`, transformOrigin: i === 0 ? "right center" : "left center" }}>
            <Title
              size={valueSize}
              color={t.id === "noticias" ? undefined : colors[i]}
              style={
                t.id === "noticias"
                  ? { background: colors[i], color: onColor(colors[i]) }
                  : t.id === "neon"
                    ? { color: t.text, textShadow: `0 0 4px #fff8, 0 0 16px ${colors[i]}, 0 0 38px ${colors[i]}` }
                    : undefined
              }
            >
              {parsed ? <CountUp parsed={parsed} progress={countProgress(c, 9 + i * 6)} size={valueSize} /> : it.value}
            </Title>
          </div>
        ) : null}
      </div>
    );
  };
  return (
    <Frame>
      {c.h.text ? (
        <div style={{ ...rise(c, 0, 10), marginBottom: 14, alignSelf: "center" }}>
          <Title size={Math.min(54, fitFont(c.h.text, { max: 54, min: 32, width: contentWidth(c), cw: t.titleCw }))}>{c.h.text}</Title>
        </div>
      ) : null}
      <div style={{ display: "flex", alignItems: "center", gap: 26, alignSelf: "center" }}>
        {col(0)}
        <div
          style={{
            width: 96,
            height: 96,
            flexShrink: 0,
            transform: `scale(${vs}) rotate(${(1 - vs) * -90}deg)`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Chip
            size={34}
            color={t.text}
            style={{
              width: 84,
              height: 84,
              padding: 0,
              borderRadius: t.id === "noticias" || t.id === "deportivo" ? 0 : "50%",
              fontFamily: t.titleFont,
              fontWeight: t.titleWeight,
            }}
          >
            VS
          </Chip>
        </div>
        {col(1)}
      </div>
    </Frame>
  );
};

// ---------- Lista ----------

export const ListKind: React.FC = () => {
  const c = useHl();
  const t = c.theme;
  const items = (c.h.items ?? []).filter((i) => i.label || i.value).slice(0, 4);
  if (!items.length) return <Headline />;
  const w = contentWidth(c) - 100;
  const longest = items.reduce((m, it) => Math.max(m, `${it.label}  ${it.value}`.length), 0);
  const size = Math.min(58, fitFont("x".repeat(longest), { max: 58, min: 34, width: w, lines: 1, cw: (t.titleCw + t.bodyCw) / 2 }));
  const reverse = c.align === "right";
  return (
    <Frame>
      {c.h.text ? (
        <div style={{ ...rise(c, 0, 10), marginBottom: 16 }}>
          <Title size={Math.round(size * 1.05)}>{c.h.text}</Title>
        </div>
      ) : null}
      <div style={{ display: "flex", flexDirection: "column", gap: 14, alignItems: reverse ? "flex-end" : "flex-start" }}>
        {items.map((it, i) => {
          const d = 5 + i * 7;
          const enter = sp(c, d, { damping: 17, stiffness: 160 });
          const badge = sp(c, d + 2, { damping: 9, stiffness: 200 });
          return (
            <div
              key={i}
              style={{
                display: "flex",
                flexDirection: reverse ? "row-reverse" : "row",
                alignItems: "center",
                gap: 20,
                opacity: Math.min(1, enter * 1.6),
                transform: `translateX(${(1 - enter) * (reverse ? 50 : -50)}px)`,
              }}
            >
              <div style={{ transform: `scale(${badge})`, flexShrink: 0 }}>
                <Chip
                  size={Math.round(size * 0.58)}
                  color={t.primary}
                  style={{ width: size * 1.05, height: size * 1.05, padding: 0, borderRadius: t.id === "minimal" || t.id === "neon" ? "50%" : undefined }}
                >
                  {i + 1}
                </Chip>
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: reverse ? "row-reverse" : "row",
                  alignItems: "baseline",
                  flexWrap: "wrap",
                  columnGap: 16,
                  justifyContent: reverse ? "flex-end" : "flex-start",
                }}
              >
                <Title size={size} boxed={false}>
                  {it.label}
                </Title>
                {it.value ? (
                  <Sub size={size * 0.72} color={t.id === "noticias" ? t.text : t.primary} style={{ fontWeight: 800, borderLeft: "none", borderRight: "none" }}>
                    {it.value}
                  </Sub>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </Frame>
  );
};

// ---------- Cita ----------

export const Quote: React.FC = () => {
  const c = useHl();
  const t = c.theme;
  const words = splitWords(c.h.text);
  const size = fitFont(c.h.text, { max: 72, min: 38, width: contentWidth(c) - 60, lines: 3, cw: 0.55 });
  const mark = sp(c, 0, { damping: 10, stiffness: 140 });
  // Whole quote readable within ~1.2 s whatever the template tempo.
  const per = Math.max(0.6, Math.min(2.2, 30 / Math.max(1, words.length))) / t.tempo;
  const lastWord = 6 + words.length * per;
  const author = sp(c, lastWord / t.tempo + 2);
  const markSize = Math.round(size * 3.4);
  const markColor = t.primary;
  const markStyle: React.CSSProperties = {
    fontFamily: fontOr(t.markFont),
    fontWeight: 700,
    fontSize: markSize,
    lineHeight: 1,
    height: markSize * 0.42,
    color: markColor,
    textShadow: t.id === "neon" ? `0 0 12px ${t.primary}, 0 0 30px ${t.primary}` : "0 4px 16px rgba(0,0,0,0.35)",
  };
  return (
    <Frame padding={t.id === "minimal" ? "0" : undefined}>
      <div
        style={{
          ...markStyle,
          alignSelf: c.align === "right" ? "flex-end" : "flex-start",
          transform: `scale(${mark}) rotate(${(1 - mark) * -20}deg)`,
          transformOrigin: "left bottom",
          marginBottom: 4,
        }}
      >
        “
      </div>
      <div
        style={{
          fontFamily: t.quoteFont,
          fontStyle: "italic",
          fontWeight: t.id === "elegante" ? 400 : 600,
          fontSize: size,
          lineHeight: 1.28,
          color: t.text,
          textShadow: t.id === "neon" ? `0 0 10px ${withAlpha(t.primary, 0.6)}` : t.id === "documental" || t.id === "noticias" ? "none" : t.titleShadow,
          display: "flex",
          flexWrap: "wrap",
          columnGap: "0.25em",
          justifyContent: flexAlign(c.align),
          paddingLeft: c.align === "left" ? 24 : 0,
          paddingRight: c.align === "right" ? 24 : 0,
        }}
      >
        {words.map((w, i) => {
          const p = ramp(c, 6 + i * per, 8);
          return (
            <span key={i} style={{ opacity: p, transform: `translateY(${(1 - p) * 10}px)`, display: "inline-block" }}>
              {w}
            </span>
          );
        })}
      </div>
      {c.h.secondaryText ? (
        <div
          style={{
            opacity: author,
            transform: `translateX(${(1 - author) * (c.align === "right" ? -20 : 20)}px)`,
            marginTop: 18,
            alignSelf: c.align === "left" ? "flex-end" : c.align === "right" ? "flex-start" : "center",
          }}
        >
          <Sub size={36} color={t.primary} style={{ fontWeight: 700 }}>
            — {c.h.secondaryText}
          </Sub>
        </div>
      ) : null}
    </Frame>
  );
};

const fontOr = (f: string) => `${f}, Georgia, serif`;

// ---------- Frase ----------

export const Phrase: React.FC = () => {
  const c = useHl();
  const t = c.theme;
  const oneLine = fitFont(c.h.text, { max: 176, min: 72, width: contentWidth(c), lines: 1, cw: t.titleCw });
  const size = oneLine >= 104 ? oneLine : fitFont(c.h.text, { max: 150, min: 72, width: contentWidth(c), lines: 2, cw: t.titleCw * 1.05 });
  const punch = sp(c, 0, { damping: 9, stiffness: 210, mass: 0.8 });
  const scale = interpolate(punch, [0, 1], [t.id === "elegante" ? 1.08 : 1.7, 1]);
  const shake = c.frame > 2 && c.frame < 12 && t.id === "deportivo" ? Math.sin(c.frame * 2.4) * (12 - c.frame) * 0.8 : 0;
  const line = sp(c, 7, { damping: 20, stiffness: 140 });
  return (
    <Frame>
      <div
        style={{
          transform: `translateX(${shake}px) scale(${scale})`,
          opacity: Math.min(1, punch * 2.2),
          transformOrigin: "center",
        }}
      >
        <Title size={size} style={{ lineHeight: 1 }}>
          {c.h.text}
        </Title>
      </div>
      <AccentLine progress={line} width={Math.min(contentWidth(c), Math.max(220, size * 2.6))} style={{ marginTop: 18 }} />
    </Frame>
  );
};

export const KIND_COMPONENTS: Record<HighlightKind, React.FC> = {
  headline: Headline,
  profile: Profile,
  place: Place,
  number: NumberKind,
  date: DateKind,
  timeline: Timeline,
  compare: Compare,
  list: ListKind,
  quote: Quote,
  phrase: Phrase,
};
