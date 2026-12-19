"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { QuotaBadge } from "./QuotaBadge";
import { WebImport } from "./WebImport";
import { PasteZone } from "./PasteZone";
import { AIPicker } from "@/components/AIPicker";
import type { AIChoice } from "@/lib/ai-models";

type SearchIn = "stock" | "openverse" | "wikimedia" | "brave";
const ASSET_PROVIDER_LABEL: Record<string, string> = {
  pexels: "Pexels",
  pixabay: "Pixabay",
  openverse: "Openverse",
  wikimedia: "Wikimedia",
  brave: "Brave",
  web: "Web",
  upload: "Propio",
};
import {
  FRAMING_LABELS,
  MOTION_LABELS,
  TRANSITION_LABELS,
  framingFor,
  sourceLabel,
  type SceneFraming,
  type Asset,
  type AssetType,
  type Motion,
  type Project,
  type Scene,
  type Transition,
  type Word,
} from "@/lib/types";

const MOTIONS = Object.entries(MOTION_LABELS) as [Motion, string][];
const TRANSITIONS = Object.entries(TRANSITION_LABELS) as [Transition, string][];

export function SceneInspector({
  project,
  scene,
  index,
  onChange,
  onWordsChange,
  onRegenerate,
  highlightsSlot,
  pendingGoogleLeft = 0,
  onNextPending,
  missingLeft = 0,
  onNextMissing,
}: {
  project: Project;
  scene: Scene;
  index: number;
  onChange: (patch: Partial<Scene>) => void;
  onWordsChange: (words: Word[]) => void;
  onRegenerate: (from: "scenes" | "stock", ai?: AIChoice) => void;
  /** Highlights editor for this scene (rendered between the style and the transcript sections). */
  highlightsSlot?: ReactNode;
  /** Other scenes still waiting for a Google image, and how to jump to the next one. */
  pendingGoogleLeft?: number;
  onNextPending?: () => void;
  /** Scenes no automatic source found media for, and how to jump to the next one. */
  missingLeft?: number;
  onNextMissing?: () => void;
}) {
  // Specific sources (people, places…) search the AI's proper-name query; generic stock, the English keywords.
  const [query, setQuery] = useState(() =>
    scene.query && scene.source && scene.source.provider !== "pexels" && scene.source.provider !== "pixabay"
      ? scene.query
      : scene.keywords.join(" "),
  );
  const [type, setType] = useState<AssetType>(scene.asset?.type ?? scene.source?.type ?? scene.mediaType);
  // "stock" = Pexels + Pixabay together; otherwise a single provider (web ones are image-only).
  const [searchIn, setSearchIn] = useState<SearchIn>(() => {
    const p = scene.source?.provider;
    if (p === "google") return "wikimedia"; // the pipeline left Wikimedia suggestions for Google scenes
    return p === "openverse" || p === "wikimedia" || p === "brave" ? p : "stock";
  });
  const imageOnly = searchIn !== "stock";
  const [results, setResults] = useState<Asset[]>(scene.alternatives);
  const [searching, setSearching] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [quotaKey, setQuotaKey] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [ai, setAI] = useState<AIChoice>({ engine: project.sceneAI, model: project.aiModel, effort: project.aiEffort });

  const search = async () => {
    setSearching(true);
    setMsg("");
    const prov = searchIn === "stock" ? "" : `&provider=${searchIn}`;
    const r = await fetch(`/api/stock/search?q=${encodeURIComponent(query)}&type=${imageOnly ? "image" : type}${prov}`);
    const d = (await r.json()) as { results: Asset[]; errors: string[] };
    setResults(d.results);
    setSearching(false);
    setQuotaKey((k) => k + 1);
    if (d.errors.length) setMsg(d.errors.join(" · "));
    else if (!d.results.length) setMsg("Sin resultados. Prueba otras palabras en inglés.");
  };

  const pick = async (a: Asset) => {
    setPicking(a.id);
    setMsg("");
    const r = await fetch(`/api/projects/${project.id}/asset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(a),
    });
    const d = await r.json();
    setPicking(null);
    if (!r.ok) return setMsg(d.error || "No se pudo descargar.");
    onChange({ asset: d.asset, mediaType: a.type, alternatives: results, ...(searchIn === "stock" ? { keywords: query.split(/\s+/).filter(Boolean).slice(0, 4) } : {}) });
  };

  /** fromGoogle: pasted from the clipboard (Google Images) → framed like a Google scene. */
  const upload = async (file: File, fromGoogle = false) => {
    setPicking("upload");
    const fd = new FormData();
    fd.set("file", file);
    fd.set("purpose", "asset");
    const r = await fetch(`/api/projects/${project.id}/upload`, { method: "POST", body: fd });
    const d = await r.json();
    setPicking(null);
    if (!r.ok) return setMsg(d.error);
    onChange({ asset: fromGoogle ? { ...d.asset, origin: "google" } : d.asset, mediaType: d.asset.type });
  };

  const importUrl = async (url: string) => {
    setPicking("web");
    setMsg("");
    const r = await fetch(`/api/projects/${project.id}/import-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const d = await r.json();
    setPicking(null);
    if (!r.ok) return setMsg(d.error || "No se pudo importar.");
    onChange({ asset: d.asset, mediaType: d.asset.type });
  };

  // Latest handlers for the global paste listener
  const handlers = useRef({ upload, importUrl });
  handlers.current = { upload, importUrl };

  // ⌘V anywhere in the editor (outside text fields): pasted image file → upload, pasted URL → import
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/") || f.type.startsWith("video/"));
      if (file) {
        e.preventDefault();
        return void handlers.current.upload(file, true);
      }
      const text = e.clipboardData?.getData("text/plain")?.trim() ?? "";
      if (/^(https?:\/\/|data:image\/)/i.test(text)) {
        e.preventDefault();
        void handlers.current.importUrl(text);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) return void upload(file);
    const uri =
      e.dataTransfer.getData("text/uri-list").split("\n").find((l) => l && !l.startsWith("#")) ||
      e.dataTransfer.getData("text/plain");
    if (uri) void importUrl(uri.trim());
  };

  const sceneWordIdx = project.words
    .map((w, i) => ({ w, i }))
    .filter(({ w }) => (w.start + w.end) / 2 >= scene.start && (w.start + w.end) / 2 < scene.end);

  return (
    <div className="space-y-5 text-sm">
      <div>
        <div className="text-xs text-white/40 mb-1">
          Escena {index + 1} · {scene.start.toFixed(2)}s – {scene.end.toFixed(2)}s
        </div>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          title="Arrastra aquí una imagen o video (desde tu equipo o desde Google Imágenes)"
          className={`relative aspect-video rounded-md overflow-hidden bg-black/60 ${dragOver ? "ring-2 ring-amber-400" : ""}`}
        >
          {(dragOver || picking === "web" || picking === "upload") && (
            <div className="absolute inset-0 z-10 bg-black/60 grid place-items-center text-xs">
              {dragOver ? "Suelta para usar en esta escena" : "Importando…"}
            </div>
          )}
          {scene.asset?.type === "video" ? (
            <video key={scene.asset.src} src={scene.asset.src} muted autoPlay loop playsInline className="w-full h-full object-cover" />
          ) : scene.asset ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={scene.asset.src} alt="" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full grid place-items-center text-white/30">Sin recurso</div>
          )}
        </div>
        {scene.asset?.credit && (
          <div className="text-[11px] text-white/40 mt-1">
            {scene.asset.pageUrl ? (
              <a href={scene.asset.pageUrl} target="_blank" rel="noreferrer" className="hover:text-white underline">
                {scene.asset.provider === "pexels" || scene.asset.provider === "pixabay"
                  ? `${scene.asset.type === "video" ? "Video" : "Foto"} de ${scene.asset.credit}`
                  : `Fuente: ${scene.asset.credit}`}
              </a>
            ) : (
              scene.asset.credit
            )}
          </div>
        )}
        {scene.asset?.type === "video" && scene.asset.duration && scene.asset.duration < scene.end - scene.start && (
          <div className="text-[11px] text-sky-300/80 mt-1">
            Cámara lenta: el clip dura {scene.asset.duration.toFixed(1)} s y la escena {(scene.end - scene.start).toFixed(1)} s, se
            reproduce a {Math.round((scene.asset.duration / (scene.end - scene.start)) * 100)} % de velocidad.
          </div>
        )}
      </div>

      {scene.pendingGoogle && !scene.asset && (
        <section className="rounded-md border border-violet-400/40 bg-violet-500/10 p-3 space-y-2">
          <div className="text-violet-200 text-sm font-medium">A esta escena le toca Google Imágenes</div>
          <p className="text-xs text-white/60">
            Ábrelo con la búsqueda preparada, en la imagen elegida usa «Copiar imagen» (clic derecho) y pégala en el recuadro:
            se asigna sola a la escena.{results.length > 0 && " Abajo tienes también sugerencias de Wikimedia por si alguna te sirve."}
          </p>
          <a
            className="btn-primary w-full"
            target="_blank"
            rel="noreferrer"
            href={`https://www.google.com/search?tbm=isch&tbs=il:cl&q=${encodeURIComponent(query)}`}
          >
            Abrir Google Imágenes ↗
          </a>
          <PasteZone accent busy={picking === "web" || picking === "upload"} onFile={(f) => upload(f, true)} onUrl={importUrl} />
        </section>
      )}
      {!scene.pendingGoogle && !scene.asset && (
        <section className="rounded-md border border-orange-400/40 bg-orange-500/10 p-3 space-y-1">
          <div className="text-orange-200 text-sm font-medium">Esta escena no tiene medio</div>
          <p className="text-xs text-white/60">
            Ninguna fuente encontró un recurso. Prueba otra búsqueda o fuente abajo, súbelo tú o pega una imagen.
          </p>
        </section>
      )}
      {missingLeft > (!scene.pendingGoogle && !scene.asset ? 1 : 0) && onNextMissing && (
        <button className="btn w-full -mt-2 text-orange-200 border-orange-400/40" onClick={onNextMissing}>
          Siguiente escena sin medio ({missingLeft}) →
        </button>
      )}
      {!scene.pendingGoogle && pendingGoogleLeft > 0 && onNextPending && (
        <button className="btn w-full -mt-2 text-violet-200 border-violet-400/40" onClick={onNextPending}>
          Siguiente escena pendiente de Google ({pendingGoogleLeft}) →
        </button>
      )}
      {scene.source && (
        <div className="text-[11px] text-white/40 -mt-3">
          Fuente elegida por la IA: {sourceLabel(scene.source)}
          {scene.sourceReason ? ` — ${scene.sourceReason}` : ""}
        </div>
      )}

      <section>
        <label className="label">Buscar recursos</label>
        <div className="flex gap-1.5 mb-1.5">
          <select className="input !w-auto flex-1 min-w-0" value={searchIn} onChange={(e) => setSearchIn(e.target.value as SearchIn)} title="Dónde buscar">
            <option value="stock">Pexels + Pixabay</option>
            <option value="openverse">Openverse (licencia libre)</option>
            <option value="wikimedia">Wikimedia Commons</option>
            <option value="brave">Brave (web)</option>
          </select>
          {imageOnly ? (
            <span className="w-24 shrink-0 grid place-items-center text-xs text-white/50">Foto</span>
          ) : (
            <select className="input !w-24 shrink-0" value={type} onChange={(e) => setType(e.target.value as AssetType)}>
              <option value="video">Video</option>
              <option value="image">Foto</option>
            </select>
          )}
        </div>
        <div className="flex gap-1.5">
          <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} placeholder="términos en inglés, p. ej. city at night" />
          <button className="btn" onClick={search} disabled={searching || !query.trim()}>
            {searching ? "…" : "Buscar"}
          </button>
        </div>
        {msg && <p className="text-xs text-amber-300 mt-1.5">{msg}</p>}
        <QuotaBadge refreshKey={quotaKey} />
        {results.length > 0 && (
          <div className="grid grid-cols-3 gap-1.5 mt-2">
            {results.map((a) => (
              <button
                key={a.id}
                onClick={() => pick(a)}
                disabled={!!picking}
                title={a.credit}
                className={`relative aspect-video rounded overflow-hidden border ${scene.asset?.id === a.id ? "border-amber-400" : "border-transparent hover:border-white/40"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.thumb} alt="" className="w-full h-full object-cover" />
                <span className="absolute top-0.5 left-0.5 text-[9px] bg-black/70 px-1 rounded">
                  {ASSET_PROVIDER_LABEL[a.provider] ?? a.provider}
                  {a.type === "video" ? " · vid" : ""}
                </span>
                {picking === a.id && <span className="absolute inset-0 bg-black/60 grid place-items-center text-xs">Descargando…</span>}
              </button>
            ))}
          </div>
        )}
        <label className="btn mt-2 w-full cursor-pointer">
          {picking === "upload" ? "Subiendo…" : "Subir imagen o video propio"}
          <input type="file" accept="image/*,video/*" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </label>
      </section>

      <WebImport keywords={query} busy={picking === "web"} onImportUrl={importUrl}>
        <PasteZone busy={picking === "web" || picking === "upload"} onFile={(f) => upload(f, true)} onUrl={importUrl} />
      </WebImport>

      <section className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Movimiento</label>
          <select className="input" value={scene.motion} onChange={(e) => onChange({ motion: e.target.value as Motion })}>
            {MOTIONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Transición de entrada</label>
          <select className="input" value={scene.transition} onChange={(e) => onChange({ transition: e.target.value as Transition })}>
            {TRANSITIONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        {scene.asset?.type === "image" && (
          <div className="col-span-2">
            <label className="label">Encuadre de la imagen</label>
            <select
              className="input"
              value={scene.framing ?? "auto"}
              onChange={(e) => onChange({ framing: e.target.value === "auto" ? undefined : (e.target.value as SceneFraming) })}
            >
              {(Object.entries(FRAMING_LABELS) as [SceneFraming, string][]).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <div className="text-[11px] text-white/40 mt-1">
              Ahora: {framingFor(scene) === "framed" ? "enmarcada con fondo desenfocado" : "pantalla completa"}
            </div>
          </div>
        )}
      </section>

      {highlightsSlot}

      {(scene.overlayText || !highlightsSlot) && (
        <section>
          <label className="label">Texto libre (antiguo)</label>
          <input className="input" value={scene.overlayText ?? ""} onChange={(e) => onChange({ overlayText: e.target.value || undefined })} placeholder="p. ej. un dato o un título" />
          {highlightsSlot ? <p className="text-[11px] text-white/40 mt-1">Bórralo y usa los textos destacados de arriba.</p> : null}
        </section>
      )}

      <section>
        <label className="label">Corregir transcripción de esta escena</label>
        <div className="flex flex-wrap gap-1">
          {sceneWordIdx.map(({ w, i }) => (
            <input
              key={i}
              value={w.text}
              size={Math.max(2, w.text.length)}
              onChange={(e) => {
                const words = [...project.words];
                words[i] = { ...w, text: e.target.value };
                onWordsChange(words);
              }}
              className="bg-black/40 border border-white/10 rounded px-1 py-0.5 text-xs focus:border-amber-400 outline-none"
            />
          ))}
        </div>
      </section>

      <section className="border-t border-white/10 pt-4 space-y-2">
        <label className="label">Regenerar</label>
        <div>
          <div className="text-[11px] text-white/40 mb-1">IA para «Escenas con IA»</div>
          <AIPicker value={ai} onChange={setAI} compact />
        </div>
        <div className="flex gap-2">
          <button
            className="btn flex-1"
            onClick={() =>
              confirm("Se volverán a crear todas las escenas y los textos destacados; se perderán tus cambios. ¿Seguir?") && onRegenerate("scenes", ai)
            }
          >
            Escenas con IA
          </button>
          <button
            className="btn flex-1"
            onClick={() => confirm("Se buscará stock nuevo para todas las escenas. ¿Seguir?") && onRegenerate("stock")}
          >
            Todo el stock
          </button>
        </div>
      </section>
    </div>
  );
}
