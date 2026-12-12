"use client";

import { FONTS, type FontName, type SubtitlePreset, type SubtitleStyle } from "@/lib/types";

const PRESETS: [SubtitlePreset, string][] = [
  ["karaoke", "Karaoke"],
  ["word", "Palabra a palabra"],
  ["block", "Clásico"],
  ["none", "Ninguno"],
];

export function SubtitleStylePanel({ value, onChange }: { value: SubtitleStyle; onChange: (v: SubtitleStyle) => void }) {
  const set = <K extends keyof SubtitleStyle>(k: K, v: SubtitleStyle[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="space-y-4 text-sm">
      <div>
        <label className="label">Estilo</label>
        <div className="grid grid-cols-2 gap-1.5">
          {PRESETS.map(([p, l]) => (
            <button key={p} onClick={() => set("preset", p)} className={`btn ${value.preset === p ? "border-amber-400 text-amber-300" : ""}`}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Fuente</label>
          <select className="input" value={value.fontFamily} onChange={(e) => set("fontFamily", e.target.value as FontName)}>
            {FONTS.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Posición</label>
          <select className="input" value={value.position} onChange={(e) => set("position", e.target.value as SubtitleStyle["position"])}>
            <option value="bottom">Abajo</option>
            <option value="center">Centro</option>
            <option value="top">Arriba</option>
          </select>
        </div>
      </div>
      <Range label="Tamaño" min={32} max={120} value={value.fontSize} onChange={(v) => set("fontSize", v)} suffix="px" />
      <Range label="Palabras por línea" min={1} max={10} value={value.wordsPerLine} onChange={(v) => set("wordsPerLine", v)} />
      <Range label="Contorno" min={0} max={16} value={value.strokeWidth} onChange={(v) => set("strokeWidth", v)} suffix="px" />
      <div className="grid grid-cols-3 gap-3">
        <Color label="Texto" value={value.color} onChange={(v) => set("color", v)} />
        <Color label="Resaltado" value={value.highlightColor} onChange={(v) => set("highlightColor", v)} />
        <Color label="Contorno" value={value.strokeColor} onChange={(v) => set("strokeColor", v)} />
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={value.uppercase} onChange={(e) => set("uppercase", e.target.checked)} /> MAYÚSCULAS
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={value.background} onChange={(e) => set("background", e.target.checked)} /> Caja de fondo
      </label>
      <p className="text-xs text-white/40">Para corregir palabras mal transcritas, usa la pestaña Escena.</p>
    </div>
  );
}

export function Range({ label, min, max, step = 1, value, onChange, suffix = "" }: { label: string; min: number; max: number; step?: number; value: number; onChange: (v: number) => void; suffix?: string }) {
  return (
    <div>
      <label className="label !flex justify-between gap-2">
        <span>{label}</span>
        <span className="text-white/70 normal-case">
          {value}
          {suffix}
        </span>
      </label>
      <input type="range" className="w-full accent-amber-400" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
    </div>
  );
}

export function Color({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input type="color" className="w-full h-8 bg-transparent rounded cursor-pointer" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
