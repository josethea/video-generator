"use client";

import Link from "next/link";
import { AIPicker, savedAIChoice } from "@/components/AIPicker";
import type { AIChoice } from "@/lib/ai-models";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BrandPanel } from "@/components/editor/BrandPanel";
import { CategoryCard } from "@/components/channels/CategoryCard";
import { PresetEditor } from "@/components/channels/PresetEditor";
import { CATEGORY_IDS, CHANNEL_CATEGORIES, presetFor } from "@/lib/channel-presets";
import type { Brand, ChannelCategory, ChannelPreset } from "@/lib/types";

type Suggestion = { category: ChannelCategory; reason: string; preset: ChannelPreset };
type SuggestState = { engine: string; label?: string; styleNotes: string; suggestions: Suggestion[] };

export default function NewChannel() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [ai, setAI] = useState<AIChoice>({ engine: "claude" });
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [sugg, setSugg] = useState<SuggestState | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [category, setCategory] = useState<ChannelCategory | null>(null);
  const [preset, setPreset] = useState<ChannelPreset | null>(null);
  const [brand, setBrand] = useState<Brand | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    // Last pick of any AI task; "sin IA" makes no sense here (it is the fallback anyway).
    const saved = savedAIChoice();
    setAI(saved.engine === "none" ? { engine: "claude" } : saved);
    fetch("/api/brand")
      .then((r) => r.json())
      .then(setBrand)
      .catch(() => {});
    return () => abort.current?.abort();
  }, []);

  useEffect(() => {
    if (!loading) return;
    const t0 = Date.now();
    const t = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(t);
  }, [loading]);

  const suggest = async () => {
    if (!name.trim() && !description.trim()) return setError("Escribe el nombre o de qué trata el canal.");
    setError("");
    setLoading(true);
    setElapsed(0);
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    try {
      const r = await fetch("/api/channels/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description, engine: ai.engine, model: ai.model, effort: ai.effort }),
        signal: ac.signal,
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "No se pudo sugerir el tipo.");
      setSugg(d);
    } catch (e) {
      if (!ac.signal.aborted) setError((e as Error).message);
    } finally {
      if (abort.current === ac) setLoading(false);
    }
  };

  const choose = (c: ChannelCategory) => {
    const fromAI = sugg?.suggestions.find((s) => s.category === c);
    const p = fromAI ? structuredClone(fromAI.preset) : presetFor(c);
    if (!fromAI && sugg?.styleNotes) p.styleNotes = sugg.styleNotes;
    setCategory(c);
    setPreset(p);
    window.scrollTo({ top: 0 });
  };

  const save = async () => {
    if (!category || !preset) return;
    if (!name.trim()) return setError("El canal necesita un nombre.");
    setSaving(true);
    setError("");
    const r = await fetch("/api/channels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description, category, preset, brand }),
    });
    const d = await r.json();
    if (!r.ok) {
      setSaving(false);
      return setError(d.error || "No se pudo crear el canal.");
    }
    router.push(`/canales/${d.id}`);
  };

  // ---------- Step 2: preset ----------
  if (category && preset) {
    const c = CHANNEL_CATEGORIES[category];
    return (
      <main className="max-w-5xl mx-auto p-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <button className="text-sm text-white/50 hover:text-white" onClick={() => setCategory(null)}>
              ← Cambiar tipo
            </button>
            <h1 className="text-2xl font-semibold mt-1 truncate">
              {c.emoji} {name || "Nuevo canal"} <span className="text-white/40 text-lg font-normal">· {c.label}</span>
            </h1>
          </div>
          <button className="btn-primary px-5 py-2" onClick={save} disabled={saving || !name.trim()}>
            {saving ? "Guardando…" : "Crear canal →"}
          </button>
        </div>
        {error && <p className="text-red-400 text-sm">{error}</p>}

        <section className="panel p-4 grid sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Nombre del canal</label>
            <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="label">De qué trata</label>
            <input className="input" value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </section>

        <PresetEditor value={preset} onChange={setPreset} category={category} />

        {brand && (
          <section className="panel p-4 space-y-3">
            <div>
              <h3 className="font-medium">Marca del canal</h3>
              <p className="text-xs text-white/40">Logo y color de acento de los videos de este canal. Parte de tu marca por defecto.</p>
            </div>
            <div className="max-w-md">
              <BrandPanel standalone value={brand} onChange={setBrand} />
            </div>
          </section>
        )}

        <div className="flex justify-end gap-2">
          <button className="btn" onClick={() => setCategory(null)}>
            ← Cambiar tipo
          </button>
          <button className="btn-primary px-5 py-2" onClick={save} disabled={saving || !name.trim()}>
            {saving ? "Guardando…" : "Crear canal →"}
          </button>
        </div>
      </main>
    );
  }

  // ---------- Step 1: name + type ----------
  const suggested = new Set(sugg?.suggestions.map((s) => s.category));
  return (
    <main className="max-w-4xl mx-auto p-6 space-y-5">
      <div>
        <Link href="/" className="text-sm text-white/50 hover:text-white">
          ← Inicio
        </Link>
        <h1 className="text-2xl font-semibold mt-1">Nuevo canal</h1>
        <p className="text-white/50 text-sm">
          Cada canal tiene su estilo: ritmo, transiciones, rótulos, letras, paleta y fuentes. Todos los videos que crees dentro lo usarán.
        </p>
      </div>

      <section className="panel p-5 space-y-4">
        <h2 className="font-medium">1 · Tu canal</h2>
        <div>
          <label className="label">Nombre</label>
          <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Historias de Latinoamérica" />
        </div>
        <div>
          <label className="label">¿De qué trata?</label>
          <textarea
            className="input min-h-20"
            value={description}
            maxLength={1000}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Documentales sobre personajes y hechos históricos de América Latina"
          />
        </div>
        <AIPicker value={ai} onChange={setAI} allowNone={false} />
        <div className="flex flex-wrap items-end gap-3">
          <button className="btn-primary px-4 py-2" onClick={suggest} disabled={loading || (!name.trim() && !description.trim())}>
            {loading ? (
              <>
                <Spinner /> Pensando… {elapsed}s
              </>
            ) : (
              "✨ Sugerir tipo con IA"
            )}
          </button>
          {loading && (
            <span className="text-xs text-white/45 basis-full sm:basis-auto">
              Puede tardar 20–60 s. Mientras tanto puedes elegir el tipo a mano más abajo.
            </span>
          )}
        </div>
        {error && <p className="text-red-400 text-sm">{error}</p>}
      </section>

      {sugg && (
        <section className="panel p-5 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-medium">2 · Tipos sugeridos</h2>
            <span className="text-xs text-white/40">
              {sugg.engine === "heuristic" ? "Sugerencia por palabras clave (la IA no respondió)" : `Sugerido por ${sugg.label ?? (sugg.engine === "codex" ? "Codex" : "Claude")}`}
            </span>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            {sugg.suggestions.map((s) => (
              <CategoryCard key={s.category} category={s.category} reason={s.reason} highlighted onClick={() => choose(s.category)} />
            ))}
          </div>
          {sugg.styleNotes && <p className="text-xs text-white/50">Notas de estilo propuestas: {sugg.styleNotes}</p>}
        </section>
      )}

      <section className="panel p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-medium">{sugg ? "O elige otro tipo" : "2 · Elige el tipo de canal"}</h2>
          {sugg && (
            <button className="btn" onClick={() => setShowAll((x) => !x)}>
              {showAll ? "Ocultar" : "Ver todos los tipos"}
            </button>
          )}
        </div>
        {(!sugg || showAll) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {CATEGORY_IDS.map((c) => (
              <CategoryCard key={c} category={c} highlighted={suggested.has(c)} onClick={() => choose(c)} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function Spinner() {
  return <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-black/30 border-t-black animate-spin" />;
}
