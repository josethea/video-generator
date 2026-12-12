"use client";

import {
  DEFAULT_LOOK,
  FONTS,
  GRADE_LABELS,
  TEMPLATE_LABELS,
  type ColorGrade,
  type FontName,
  type HighlightTemplate,
  type Look,
  type Palette,
} from "@/lib/types";
import { Color, Range } from "./SubtitleStylePanel";

/** "#rrggbb" or "#rrggbbaa" → { rgb: "#rrggbb", alpha: 0..1 } */
function splitAlpha(c: string) {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c?.trim() ?? "");
  if (!m) return { rgb: "#000000", alpha: 1 };
  return { rgb: `#${m[1]}`, alpha: m[2] ? parseInt(m[2], 16) / 255 : 1 };
}

function joinAlpha(rgb: string, alpha: number) {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `${rgb}${a}`;
}

export function LookPanel({ value, onChange }: { value: Look; onChange: (v: Look) => void }) {
  const set = <K extends keyof Look>(k: K, v: Look[K]) => onChange({ ...value, [k]: v });
  const setColor = (k: keyof Palette, v: string) => set("palette", { ...value.palette, [k]: v });
  const panel = splitAlpha(value.palette.panel);

  return (
    <div className="space-y-4 text-sm">
      <div>
        <label className="label">Plantilla de los textos destacados</label>
        <select className="input" value={value.template} onChange={(e) => set("template", e.target.value as HighlightTemplate)}>
          {(Object.keys(TEMPLATE_LABELS) as HighlightTemplate[]).map((t) => (
            <option key={t} value={t}>
              {TEMPLATE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="label">Fuente de los textos destacados</label>
        <select className="input" value={value.fontFamily} onChange={(e) => set("fontFamily", e.target.value as FontName)}>
          {FONTS.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </div>

      <div>
        <div className="label">Paleta</div>
        <div className="grid grid-cols-3 gap-3">
          <Color label="Acento" value={value.palette.primary} onChange={(v) => setColor("primary", v)} />
          <Color label="Secundario" value={value.palette.secondary} onChange={(v) => setColor("secondary", v)} />
          <Color label="Texto" value={value.palette.text} onChange={(v) => setColor("text", v)} />
        </div>
        <div className="grid grid-cols-[1fr_2fr] gap-3 mt-3 items-end">
          <Color label="Panel" value={panel.rgb} onChange={(v) => setColor("panel", joinAlpha(v, panel.alpha))} />
          <Range
            label="Opacidad del panel"
            min={0}
            max={1}
            step={0.05}
            value={Math.round(panel.alpha * 100) / 100}
            onChange={(a) => setColor("panel", joinAlpha(panel.rgb, a))}
          />
        </div>
      </div>

      <div>
        <label className="label">Color de la imagen</label>
        <select className="input" value={value.grade} onChange={(e) => set("grade", e.target.value as ColorGrade)}>
          {(Object.keys(GRADE_LABELS) as ColorGrade[]).map((g) => (
            <option key={g} value={g}>
              {GRADE_LABELS[g]}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={value.vignette} onChange={(e) => set("vignette", e.target.checked)} /> Viñeta
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={value.letterbox} onChange={(e) => set("letterbox", e.target.checked)} /> Bandas de cine
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={value.grain} onChange={(e) => set("grain", e.target.checked)} /> Grano de película
        </label>
      </div>

      <Range
        label="Duración de las transiciones"
        min={4}
        max={30}
        value={value.transitionFrames}
        onChange={(v) => set("transitionFrames", v)}
        suffix=" fotogramas"
      />

      <button className="btn w-full" onClick={() => onChange(DEFAULT_LOOK)}>
        Restablecer estilo por defecto
      </button>
    </div>
  );
}
