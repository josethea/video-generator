"use client";

import { useEffect, useState } from "react";
import { AvailableSources } from "@/components/AvailableSources";
import { LowerThirdPreview } from "./LowerThirdPreview";
import { fontFamilyFor } from "@/remotion/fonts";
import { CHANNEL_CATEGORIES, joinAlpha, presetFor, splitAlpha } from "@/lib/channel-presets";
import {
  DENSITY_LABELS,
  FONTS,
  GRADE_LABELS,
  HIGHLIGHT_KINDS,
  HIGHLIGHT_LABELS,
  MOTION_LABELS,
  TEMPLATE_LABELS,
  TRANSITION_LABELS,
  type ChannelCategory,
  type ChannelPreset,
  type ColorGrade,
  type FontName,
  type HighlightDensity,
  type HighlightTemplate,
  type Look,
  type Motion,
  type SubtitlePreset,
  type SubtitleStyle,
  type Transition,
} from "@/lib/types";

const SUB_PRESETS: [SubtitlePreset, string, string][] = [
  ["karaoke", "Karaoke", "Resalta la palabra que suena"],
  ["word", "Palabra a palabra", "Una palabra grande cada vez"],
  ["block", "Clásico", "Frases completas"],
  ["none", "Sin subtítulos", ""],
];

/** Load the stock-API availability once (same source as the project wizard). */
export function useStockKeys() {
  const [keys, setKeys] = useState<Record<string, boolean> | null>(null);
  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((h) => setKeys({ pexels: !!h.pexels, pixabay: !!h.pixabay, openverse: true, wikimedia: true, brave: !!h.brave }))
      .catch(() => {});
  }, []);
  return keys;
}

/** Editor of every section of a channel preset. Shared by "nuevo canal" and "editar canal". */
export function PresetEditor({
  value,
  onChange,
  category,
}: {
  value: ChannelPreset;
  onChange: (v: ChannelPreset) => void;
  category: ChannelCategory;
}) {
  const keys = useStockKeys();
  const set = <K extends keyof ChannelPreset>(k: K, v: ChannelPreset[K]) => onChange({ ...value, [k]: v });
  const setLook = <K extends keyof Look>(k: K, v: Look[K]) => set("look", { ...value.look, [k]: v });
  const setSub = <K extends keyof SubtitleStyle>(k: K, v: SubtitleStyle[K]) => set("subtitles", { ...value.subtitles, [k]: v });
  const setPal = (k: keyof Look["palette"], v: string) => setLook("palette", { ...value.look.palette, [k]: v });
  const [panelHex, panelAlpha] = splitAlpha(value.look.palette.panel);
  const cat = CHANNEL_CATEGORIES[category];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-white/50 min-w-0">
          Preset propuesto para <span className="text-white">{cat.emoji} {cat.label}</span>. Se aplicará a todos los videos nuevos del canal.
        </p>
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (confirm(`¿Restablecer el preset de «${cat.label}»? Se perderán tus cambios.`)) onChange(presetFor(category));
          }}
        >
          ↺ Restablecer preset del tipo
        </button>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Section title="Transiciones" hint="Se aplican en este orden, escena tras escena, y se repiten.">
          <Rotation<Transition> value={value.transitions} labels={TRANSITION_LABELS} onChange={(v) => set("transitions", v)} />
        </Section>
        <Section title="Movimientos de cámara" hint="Efecto Ken Burns sobre cada imagen o video, en rotación.">
          <Rotation<Motion> value={value.motions} labels={MOTION_LABELS} onChange={(v) => set("motions", v)} />
        </Section>
      </div>

      <Section title="Rótulos (textos destacados)" hint="Qué tipos de rótulos puede detectar la IA en la narración y cuántos.">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5">
          {HIGHLIGHT_KINDS.map((k) => {
            const on = value.highlights.kinds.includes(k);
            return (
              <label key={k} className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm cursor-pointer ${on ? "border-amber-400/60 bg-amber-400/10" : "border-white/10"}`}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(e) =>
                    set("highlights", {
                      ...value.highlights,
                      kinds: e.target.checked ? HIGHLIGHT_KINDS.filter((x) => x === k || value.highlights.kinds.includes(x)) : value.highlights.kinds.filter((x) => x !== k),
                    })
                  }
                />
                <span className="truncate">{HIGHLIGHT_LABELS[k]}</span>
              </label>
            );
          })}
        </div>
        <div className="max-w-xs">
          <label className="label">Cantidad</label>
          <select className="input" value={value.highlights.density} onChange={(e) => set("highlights", { ...value.highlights, density: e.target.value as HighlightDensity })}>
            {(Object.keys(DENSITY_LABELS) as HighlightDensity[]).map((d) => (
              <option key={d} value={d}>
                {DENSITY_LABELS[d]}
              </option>
            ))}
          </select>
        </div>
      </Section>

      <Section title="Letras (subtítulos)">
        <div className="grid lg:grid-cols-[1fr_300px] gap-4">
          <div className="space-y-3 min-w-0">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {SUB_PRESETS.map(([id, name, desc]) => (
                <button
                  type="button"
                  key={id}
                  onClick={() => setSub("preset", id)}
                  className={`text-left rounded-md border p-2 ${value.subtitles.preset === id ? "border-amber-400 bg-amber-400/10" : "border-white/10 hover:border-white/30"}`}
                >
                  <div className="text-sm font-medium">{name}</div>
                  {desc && <div className="text-[11px] text-white/50">{desc}</div>}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="label">Fuente</label>
                <select className="input" value={value.subtitles.fontFamily} onChange={(e) => setSub("fontFamily", e.target.value as FontName)}>
                  {FONTS.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Posición</label>
                <select className="input" value={value.subtitles.position} onChange={(e) => setSub("position", e.target.value as SubtitleStyle["position"])}>
                  <option value="bottom">Abajo</option>
                  <option value="center">Centro</option>
                  <option value="top">Arriba</option>
                </select>
              </div>
              <Range label="Tamaño" min={32} max={120} value={value.subtitles.fontSize} onChange={(v) => setSub("fontSize", v)} suffix="px" />
              <Range label="Palabras por línea" min={1} max={10} value={value.subtitles.wordsPerLine} onChange={(v) => setSub("wordsPerLine", v)} />
              <Range label="Contorno" min={0} max={16} value={value.subtitles.strokeWidth} onChange={(v) => setSub("strokeWidth", v)} suffix="px" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <ColorField label="Texto" value={value.subtitles.color} onChange={(v) => setSub("color", v)} />
              <ColorField label="Resaltado" value={value.subtitles.highlightColor} onChange={(v) => setSub("highlightColor", v)} />
              <ColorField label="Contorno" value={value.subtitles.strokeColor} onChange={(v) => setSub("strokeColor", v)} />
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <Toggle label="MAYÚSCULAS" value={value.subtitles.uppercase} onChange={(v) => setSub("uppercase", v)} />
              <Toggle label="Caja de fondo" value={value.subtitles.background} onChange={(v) => setSub("background", v)} />
            </div>
          </div>
          <SubtitlePreview s={value.subtitles} />
        </div>
      </Section>

      <Section title="Plantilla y paleta" hint="Diseño de los rótulos y títulos en pantalla.">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {(Object.keys(TEMPLATE_LABELS) as HighlightTemplate[]).map((t) => (
            <button
              type="button"
              key={t}
              onClick={() => setLook("template", t)}
              className={`rounded-md border p-1.5 text-left min-w-0 ${value.look.template === t ? "border-amber-400 bg-amber-400/10" : "border-white/10 hover:border-white/30"}`}
            >
              <LowerThirdPreview look={value.look} template={t} />
              <div className="text-sm mt-1.5 px-0.5">{TEMPLATE_LABELS[t]}</div>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <ColorField label="Principal" value={value.look.palette.primary} onChange={(v) => setPal("primary", v)} />
          <ColorField label="Secundario" value={value.look.palette.secondary} onChange={(v) => setPal("secondary", v)} />
          <ColorField label="Texto" value={value.look.palette.text} onChange={(v) => setPal("text", v)} />
          <ColorField label="Fondo de panel" value={panelHex} onChange={(v) => setPal("panel", joinAlpha(v, panelAlpha))} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Range
            label="Opacidad del panel"
            min={0}
            max={1}
            step={0.05}
            value={Math.round(panelAlpha * 100) / 100}
            onChange={(v) => setPal("panel", joinAlpha(panelHex, v))}
          />
          <div>
            <label className="label">Fuente de rótulos</label>
            <select className="input" value={value.look.fontFamily} onChange={(e) => setLook("fontFamily", e.target.value as FontName)}>
              {FONTS.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </div>
        </div>
      </Section>

      <Section title="Estilo visual">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Color (gradación)</label>
            <select className="input" value={value.look.grade} onChange={(e) => setLook("grade", e.target.value as ColorGrade)}>
              {(Object.keys(GRADE_LABELS) as ColorGrade[]).map((g) => (
                <option key={g} value={g}>
                  {GRADE_LABELS[g]}
                </option>
              ))}
            </select>
          </div>
          <Range label="Duración de transiciones" min={0} max={30} value={value.look.transitionFrames} onChange={(v) => setLook("transitionFrames", v)} suffix=" fotogramas" />
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <Toggle label="Viñeta" value={value.look.vignette} onChange={(v) => setLook("vignette", v)} />
          <Toggle label="Franjas de cine" value={value.look.letterbox} onChange={(v) => setLook("letterbox", v)} />
          <Toggle label="Grano de película" value={value.look.grain} onChange={(v) => setLook("grain", v)} />
        </div>
        <div>
          <label className="label">Notas de estilo para la IA</label>
          <textarea
            className="input min-h-20"
            value={value.styleNotes}
            maxLength={1000}
            onChange={(e) => set("styleNotes", e.target.value)}
            placeholder="Qué imágenes buscar y con qué tono: «imágenes de archivo, mapas antiguos, retratos; tono serio»"
          />
        </div>
      </Section>

      <Section title="Fuentes de imágenes y videos" hint="No hay que ordenarlas: la IA decide qué fuente usa cada escena y dónde cortar según la narración. Las notas de estilo de arriba la orientan.">
        <AvailableSources keys={keys} />
      </Section>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="panel p-4 space-y-3 min-w-0">
      <div>
        <h3 className="font-medium">{title}</h3>
        {hint && <p className="text-xs text-white/40">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** Ordered list of values that repeats over the scenes: add, remove and reorder chips. */
function Rotation<T extends string>({ value, labels, onChange }: { value: T[]; labels: Record<T, string>; onChange: (v: T[]) => void }) {
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {value.map((v, i) => (
          <span key={i} className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/10 pl-2.5 pr-1 py-0.5 text-xs">
            <span className="text-white/40">{i + 1}.</span> {labels[v]}
            <button type="button" className="px-1 text-white/50 hover:text-white disabled:opacity-20" disabled={i === 0} onClick={() => move(i, -1)} title="Antes">
              ←
            </button>
            <button type="button" className="px-1 text-white/50 hover:text-white disabled:opacity-20" disabled={i === value.length - 1} onClick={() => move(i, 1)} title="Después">
              →
            </button>
            <button type="button" className="px-1 text-white/50 hover:text-red-400 disabled:opacity-20" disabled={value.length === 1} onClick={() => onChange(value.filter((_, j) => j !== i))} title="Quitar">
              ✕
            </button>
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5 items-center">
        <span className="text-xs text-white/40 mr-1">Añadir:</span>
        {(Object.keys(labels) as T[]).map((k) => (
          <button
            type="button"
            key={k}
            disabled={value.length >= 12}
            onClick={() => onChange([...value, k])}
            className="text-xs rounded-full border border-white/15 px-2.5 py-0.5 text-white/70 hover:bg-white/10 disabled:opacity-30"
          >
            + {labels[k]}
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}

function Range({ label, min, max, step = 1, value, onChange, suffix = "" }: { label: string; min: number; max: number; step?: number; value: number; onChange: (v: number) => void; suffix?: string }) {
  return (
    <div className="min-w-0">
      <div className="flex justify-between gap-2 text-xs uppercase tracking-wide text-white/50 mb-1">
        <span className="truncate">{label}</span>
        <span className="text-white/70 normal-case shrink-0">
          {value}
          {suffix}
        </span>
      </div>
      <input type="range" className="w-full accent-amber-400" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const hex = value.slice(0, 7);
  return (
    <div className="min-w-0">
      <label className="label truncate">{label}</label>
      <div className="flex items-center gap-1.5">
        <input type="color" className="w-9 h-8 shrink-0 bg-transparent rounded cursor-pointer" value={hex} onChange={(e) => onChange(e.target.value)} />
        <span className="text-xs text-white/50 font-mono truncate">{hex}</span>
      </div>
    </div>
  );
}

function SubtitlePreview({ s }: { s: SubtitleStyle }) {
  let fam = s.fontFamily as string;
  try {
    fam = `${fontFamilyFor(s.fontFamily)}, ${s.fontFamily}, sans-serif`;
  } catch {}
  const words = ["La", "historia", "que", "nadie", "te", "contó"].slice(0, Math.max(1, s.preset === "word" ? 1 : s.wordsPerLine));
  const scale = 0.3;
  const stroke = s.strokeWidth * scale;
  const pos = s.position === "top" ? "top-[10%]" : s.position === "center" ? "top-1/2 -translate-y-1/2" : "bottom-[10%]";
  return (
    <div className="relative aspect-video rounded overflow-hidden bg-[radial-gradient(circle_at_30%_30%,#4b5563,#111827)] self-start">
      {s.preset === "none" ? (
        <div className="absolute inset-0 grid place-items-center text-xs text-white/40">Sin subtítulos</div>
      ) : (
        <div className={`absolute inset-x-0 ${pos} flex justify-center px-3`}>
          <div
            style={{
              fontFamily: fam,
              fontSize: s.fontSize * scale,
              fontWeight: 800,
              color: s.color,
              textTransform: s.uppercase ? "uppercase" : "none",
              WebkitTextStroke: stroke ? `${stroke}px ${s.strokeColor}` : undefined,
              paintOrder: "stroke fill",
              background: s.background ? "rgba(0,0,0,.65)" : undefined,
              padding: s.background ? "2px 6px" : undefined,
              borderRadius: 4,
              textAlign: "center",
              lineHeight: 1.15,
            }}
          >
            {(s.preset === "word" ? ["historia"] : words).map((w, i) => (
              <span key={i} style={{ color: s.preset === "karaoke" && i === 1 ? s.highlightColor : s.preset === "word" ? s.highlightColor : undefined }}>
                {w}{" "}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="absolute top-1 left-2 text-[10px] text-white/40">Vista previa</div>
    </div>
  );
}
