"use client";

import type { CSSProperties } from "react";
import { fontFamilyFor } from "@/remotion/fonts";
import type { FontName, HighlightTemplate, Look } from "@/lib/types";

const NAME = "Pablo Escobar";
const ROLE = "Líder del cartel de Medellín";

function family(f: FontName) {
  try {
    return `${fontFamilyFor(f)}, ${f}, sans-serif`;
  } catch {
    return `${f}, sans-serif`;
  }
}

/**
 * Static HTML/CSS approximation of a "Ficha de persona" rótulo for a template + palette.
 * Not the real Remotion render: just enough to compare templates at a glance.
 */
export function LowerThirdPreview({ look, template, scale = 1 }: { look: Look; template?: HighlightTemplate; scale?: number }) {
  const t = template ?? look.template;
  const { primary, secondary, text, panel } = look.palette;
  const title: CSSProperties = { fontFamily: family(look.fontFamily), color: text, lineHeight: 1.05, fontWeight: 700 };
  const sub: CSSProperties = { fontFamily: "var(--font-geist-sans), Inter, sans-serif", color: text, opacity: 0.85, fontSize: 10 * scale };
  const size = 17 * scale;

  let card: React.ReactNode;
  switch (t) {
    case "noticias":
      card = (
        <div style={{ display: "inline-flex", flexDirection: "column", maxWidth: "92%" }}>
          <div style={{ ...title, background: primary, padding: `${3 * scale}px ${8 * scale}px`, fontSize: size, textTransform: "uppercase" }}>{NAME}</div>
          <div style={{ ...sub, background: panel, color: text, padding: `${3 * scale}px ${8 * scale}px`, opacity: 1, borderLeft: `${4 * scale}px solid ${secondary}` }}>
            {ROLE}
          </div>
        </div>
      );
      break;
    case "deportivo":
      card = (
        <div style={{ display: "inline-flex", flexDirection: "column", gap: 2 * scale, maxWidth: "92%" }}>
          <div style={{ background: primary, transform: "skewX(-12deg)", padding: `${2 * scale}px ${10 * scale}px` }}>
            <div style={{ ...title, transform: "skewX(12deg)", color: "#0a0a0a", fontSize: size * 1.1, textTransform: "uppercase", fontStyle: "italic" }}>{NAME}</div>
          </div>
          <div style={{ background: panel, transform: "skewX(-12deg)", padding: `${2 * scale}px ${10 * scale}px`, alignSelf: "flex-start" }}>
            <div style={{ ...sub, transform: "skewX(12deg)", textTransform: "uppercase", fontWeight: 700, opacity: 1 }}>{ROLE}</div>
          </div>
        </div>
      );
      break;
    case "elegante":
      card = (
        <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 3 * scale, background: panel, padding: `${6 * scale}px ${14 * scale}px` }}>
          <div style={{ height: 1, width: 40 * scale, background: primary }} />
          <div style={{ ...title, fontSize: size, fontWeight: 500, letterSpacing: "0.06em" }}>{NAME}</div>
          <div style={{ ...sub, fontStyle: "italic", color: primary, opacity: 1 }}>{ROLE}</div>
          <div style={{ height: 1, width: 40 * scale, background: primary }} />
        </div>
      );
      break;
    case "neon":
      card = (
        <div
          style={{
            display: "inline-flex",
            flexDirection: "column",
            background: panel,
            border: `${1.5 * scale}px solid ${primary}`,
            borderRadius: 6 * scale,
            boxShadow: `0 0 ${8 * scale}px ${primary}, inset 0 0 ${6 * scale}px ${primary}55`,
            padding: `${5 * scale}px ${10 * scale}px`,
            maxWidth: "92%",
          }}
        >
          <div style={{ ...title, fontSize: size, textShadow: `0 0 ${6 * scale}px ${primary}` }}>{NAME}</div>
          <div style={{ ...sub, color: secondary, opacity: 1, textShadow: `0 0 ${4 * scale}px ${secondary}` }}>{ROLE}</div>
        </div>
      );
      break;
    case "minimal":
      card = (
        <div style={{ display: "inline-flex", flexDirection: "column", gap: 2 * scale, maxWidth: "92%" }}>
          <div style={{ ...title, fontSize: size, textShadow: "0 1px 6px rgba(0,0,0,.6)" }}>{NAME}</div>
          <div style={{ height: 2 * scale, width: 28 * scale, background: primary, borderRadius: 2 }} />
          <div style={{ ...sub, textShadow: "0 1px 4px rgba(0,0,0,.6)" }}>{ROLE}</div>
        </div>
      );
      break;
    default: // documental
      card = (
        <div style={{ display: "inline-flex", alignItems: "stretch", maxWidth: "92%" }}>
          <div style={{ width: 4 * scale, background: primary }} />
          <div style={{ background: panel, padding: `${4 * scale}px ${10 * scale}px` }}>
            <div style={{ ...title, fontSize: size, textTransform: "uppercase" }}>{NAME}</div>
            <div style={{ ...sub }}>{ROLE}</div>
          </div>
        </div>
      );
  }

  return (
    <div
      className="relative w-full aspect-video overflow-hidden rounded"
      style={{
        background: "radial-gradient(circle at 70% 30%, #5b6b7a 0%, #2b3440 45%, #12161c 100%)",
      }}
    >
      {look.vignette && <div className="absolute inset-0" style={{ boxShadow: "inset 0 0 40px 12px rgba(0,0,0,.75)" }} />}
      {look.letterbox && (
        <>
          <div className="absolute inset-x-0 top-0 h-[8%] bg-black" />
          <div className="absolute inset-x-0 bottom-0 h-[8%] bg-black" />
        </>
      )}
      <div
        className={`absolute inset-x-0 bottom-[12%] px-[6%] flex ${t === "elegante" ? "justify-center" : "justify-start"}`}
        style={{ fontSize: 10 * scale }}
      >
        {card}
      </div>
    </div>
  );
}
