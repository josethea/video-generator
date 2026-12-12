"use client";

import { useState } from "react";
import {
  HIGHLIGHT_KINDS,
  HIGHLIGHT_LABELS,
  HIGHLIGHT_POSITIONS,
  HIGHLIGHT_SECONDARY,
  type Highlight,
  type HighlightItem,
  type HighlightKind,
  type HighlightPosition,
  type Scene,
} from "@/lib/types";
import { defaultPosition, highlightId, highlightsInScene } from "@/lib/highlights";

/** Color used for each kind in the list and on the timeline. */
export const HIGHLIGHT_COLORS: Record<HighlightKind, string> = {
  headline: "#f59e0b",
  profile: "#38bdf8",
  place: "#34d399",
  number: "#f472b6",
  date: "#a78bfa",
  timeline: "#818cf8",
  compare: "#fb923c",
  list: "#facc15",
  quote: "#2dd4bf",
  phrase: "#f87171",
};

const TEXT_PLACEHOLDER: Record<HighlightKind, string> = {
  headline: "El cártel más poderoso del mundo",
  profile: "Pablo Escobar",
  place: "Medellín",
  number: "10.994 m",
  date: "9 de noviembre de 1989",
  timeline: "1989",
  compare: "Título (opcional)",
  list: "Título (opcional)",
  quote: "Plata o plomo",
  phrase: "Nunca lo encontraron",
};

const TEXT_LABEL: Partial<Record<HighlightKind, string>> = {
  profile: "Nombre",
  place: "Lugar",
  number: "Cifra",
  date: "Fecha",
  timeline: "Año",
  compare: "Título",
  list: "Título",
  quote: "Cita",
};

function emptyItems(kind: HighlightKind): HighlightItem[] | undefined {
  if (kind === "compare" || kind === "list") return [{ label: "", value: "" }, { label: "", value: "" }];
  return undefined;
}

function r1(n: number) {
  return Math.round(n * 10) / 10;
}

export function HighlightsPanel({
  highlights,
  scene,
  time,
  duration,
  onChange,
  onSeek,
}: {
  highlights: Highlight[];
  scene: Scene;
  time: number;
  duration: number;
  onChange: (highlights: Highlight[]) => void;
  onSeek: (t: number) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [newKind, setNewKind] = useState<HighlightKind>("headline");
  const list = highlightsInScene(highlights, scene);

  const patch = (id: string, p: Partial<Highlight>) =>
    onChange(highlights.map((h) => (h.id === id ? { ...h, ...p } : h)).sort((a, b) => a.start - b.start));
  const remove = (id: string) => onChange(highlights.filter((h) => h.id !== id));

  const add = () => {
    const start = r1(time >= scene.start && time < scene.end ? time : scene.start);
    const h: Highlight = {
      id: highlightId(),
      kind: newKind,
      text: "",
      start,
      end: Math.min(duration, r1(start + 3)),
      position: defaultPosition(newKind),
      sceneId: scene.id,
      items: emptyItems(newKind),
    };
    onChange([...highlights, h].sort((a, b) => a.start - b.start));
    setOpen(h.id);
  };

  return (
    <section>
      <div className="flex items-center justify-between mb-1.5">
        <label className="label mb-0">Textos destacados en esta escena</label>
        <span className="text-[11px] text-white/40">{list.length}</span>
      </div>
      {list.length === 0 && <p className="text-xs text-white/40 mb-2">Ninguno. Añade uno con el botón de abajo.</p>}
      <div className="space-y-1.5">
        {list.map((h) => (
          <div key={h.id} className="rounded-md border border-white/10 bg-black/30">
            <div className="flex items-center gap-2 px-2 py-1.5">
              <span className="w-1.5 self-stretch rounded" style={{ background: HIGHLIGHT_COLORS[h.kind] }} />
              <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === h.id ? null : h.id)}>
                <div className="text-[10px] uppercase tracking-wide text-white/40">
                  {HIGHLIGHT_LABELS[h.kind]} · {h.start.toFixed(1)}s · {(h.end - h.start).toFixed(1)}s
                </div>
                <div className="text-xs truncate">{summary(h) || <em className="text-white/30">vacío</em>}</div>
              </button>
              <button className="btn py-0.5 px-2 text-xs" title="Ir al inicio" onClick={() => onSeek(h.start + 0.01)}>
                Ir
              </button>
              <button className="btn py-0.5 px-2 text-xs hover:text-red-400" title="Borrar" onClick={() => remove(h.id)}>
                ✕
              </button>
            </div>
            {open === h.id && <HighlightForm h={h} duration={duration} onPatch={(p) => patch(h.id, p)} />}
          </div>
        ))}
      </div>
      <div className="flex gap-1.5 mt-2">
        <select className="input" value={newKind} onChange={(e) => setNewKind(e.target.value as HighlightKind)}>
          {HIGHLIGHT_KINDS.map((k) => (
            <option key={k} value={k}>
              {HIGHLIGHT_LABELS[k]}
            </option>
          ))}
        </select>
        <button className="btn shrink-0" onClick={add}>
          + Añadir
        </button>
      </div>
    </section>
  );
}

function summary(h: Highlight) {
  const items = h.items?.map((i) => [i.label, i.value].filter(Boolean).join(": ")).join(" · ");
  return [h.text, h.secondaryText, items].filter(Boolean).join(" — ");
}

function HighlightForm({ h, duration, onPatch }: { h: Highlight; duration: number; onPatch: (p: Partial<Highlight>) => void }) {
  const secondary = HIGHLIGHT_SECONDARY[h.kind];
  const len = r1(h.end - h.start);

  const changeKind = (kind: HighlightKind) => {
    const p: Partial<Highlight> = { kind };
    if ((kind === "compare" || kind === "list") && !(h.items && h.items.length >= 2)) p.items = emptyItems(kind);
    if (kind === "compare" && h.items && h.items.length > 2) p.items = h.items.slice(0, 2);
    onPatch(p);
  };

  const setItems = (items: HighlightItem[]) => onPatch({ items });

  return (
    <div className="border-t border-white/10 p-2 space-y-2 text-xs">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Tipo</label>
          <select className="input" value={h.kind} onChange={(e) => changeKind(e.target.value as HighlightKind)}>
            {HIGHLIGHT_KINDS.map((k) => (
              <option key={k} value={k}>
                {HIGHLIGHT_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Posición</label>
          <select className="input" value={h.position} onChange={(e) => onPatch({ position: e.target.value as HighlightPosition })}>
            {(Object.keys(HIGHLIGHT_POSITIONS) as HighlightPosition[]).map((p) => (
              <option key={p} value={p}>
                {HIGHLIGHT_POSITIONS[p]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="label">{TEXT_LABEL[h.kind] ?? "Texto"}</label>
        {h.kind === "quote" || h.kind === "headline" ? (
          <textarea className="input" rows={2} value={h.text} placeholder={TEXT_PLACEHOLDER[h.kind]} onChange={(e) => onPatch({ text: e.target.value })} />
        ) : (
          <input className="input" value={h.text} placeholder={TEXT_PLACEHOLDER[h.kind]} onChange={(e) => onPatch({ text: e.target.value })} />
        )}
      </div>

      {secondary && (
        <div>
          <label className="label">{secondary[0]}</label>
          <input
            className="input"
            value={h.secondaryText ?? ""}
            placeholder={secondary[1]}
            onChange={(e) => onPatch({ secondaryText: e.target.value || undefined })}
          />
        </div>
      )}

      {h.kind === "headline" && (
        <div>
          <label className="label">Palabras resaltadas (máx. 3, separadas por comas)</label>
          <input
            className="input"
            defaultValue={(h.emphasis ?? []).join(", ")}
            placeholder="más poderoso"
            onChange={(e) => {
              const emphasis = e.target.value.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 3);
              onPatch({ emphasis: emphasis.length ? emphasis : undefined });
            }}
          />
          {(h.emphasis ?? []).some((w) => !h.text.toLowerCase().includes(w.toLowerCase())) && (
            <p className="text-[11px] text-amber-300 mt-1">Alguna palabra resaltada no aparece en el texto.</p>
          )}
        </div>
      )}

      {h.kind === "profile" && (
        <div>
          <label className="label">Años o etiqueta</label>
          <input className="input" value={h.tag ?? ""} placeholder="1949–1993" onChange={(e) => onPatch({ tag: e.target.value || undefined })} />
        </div>
      )}

      {h.kind === "place" && (
        <div>
          <label className="label">Código de país (bandera, ISO de 2 letras)</label>
          <input
            className="input uppercase"
            maxLength={2}
            value={h.countryCode ?? ""}
            placeholder="CO"
            onChange={(e) => {
              const v = e.target.value.replace(/[^a-z]/gi, "").toUpperCase();
              onPatch({ countryCode: v || undefined });
            }}
          />
        </div>
      )}

      {(h.kind === "compare" || h.kind === "list") && (
        <ItemsEditor
          items={h.items ?? []}
          fixed={h.kind === "compare" ? 2 : undefined}
          onChange={setItems}
        />
      )}

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Inicio (s)</label>
          <input
            type="number"
            className="input"
            step={0.1}
            min={0}
            max={duration}
            value={r1(h.start)}
            onChange={(e) => {
              const start = Math.min(Math.max(0, +e.target.value || 0), Math.max(0, duration - 0.5));
              onPatch({ start, end: Math.min(duration, start + len) });
            }}
          />
        </div>
        <div>
          <label className="label">Duración (s)</label>
          <input
            type="number"
            className="input"
            step={0.1}
            min={0.5}
            max={20}
            value={len}
            onChange={(e) => {
              const d = Math.min(20, Math.max(0.5, +e.target.value || 0.5));
              onPatch({ end: Math.min(duration, r1(h.start + d)) });
            }}
          />
        </div>
      </div>
    </div>
  );
}

function ItemsEditor({ items, fixed, onChange }: { items: HighlightItem[]; fixed?: number; onChange: (items: HighlightItem[]) => void }) {
  const rows = fixed ? Array.from({ length: fixed }, (_, i) => items[i] ?? { label: "", value: "" }) : items;
  const set = (i: number, p: Partial<HighlightItem>) => onChange(rows.map((it, k) => (k === i ? { ...it, ...p } : it)));
  return (
    <div>
      <label className="label">{fixed ? "Elementos a comparar" : "Elementos (2–3)"}</label>
      <div className="space-y-1">
        {rows.map((it, i) => (
          <div key={i} className="flex gap-1">
            <input className="input" placeholder={fixed ? (i === 0 ? "Everest" : "Mont Blanc") : "Elemento"} value={it.label} onChange={(e) => set(i, { label: e.target.value })} />
            <input className="input" placeholder={fixed ? (i === 0 ? "8.849 m" : "4.808 m") : "Valor (opcional)"} value={it.value} onChange={(e) => set(i, { value: e.target.value })} />
            {!fixed && rows.length > 2 && (
              <button className="btn px-2" title="Quitar" onClick={() => onChange(rows.filter((_, k) => k !== i))}>
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
      {!fixed && rows.length < 3 && (
        <button className="btn mt-1 text-xs py-0.5" onClick={() => onChange([...rows, { label: "", value: "" }])}>
          + Elemento
        </button>
      )}
    </div>
  );
}
