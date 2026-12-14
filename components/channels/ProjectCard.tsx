"use client";

import Link from "next/link";

import type { RenderState } from "@/lib/types";
import { mp4Name } from "@/components/editor/ExportBar";

export type ProjectItem = {
  id: string;
  name: string;
  channelId?: string;
  createdAt: string;
  status: string;
  statusMessage?: string;
  error?: string;
  /** 1..steps while the video is being created; 0 while queued. */
  step?: number;
  steps?: number;
  duration: number;
  scenes: number;
  pendingGoogle?: number;
  /** Scenes left without media (no source found anything), once the video is ready. */
  missingMedia?: number;
  thumb?: string;
  render?: Pick<RenderState, "status" | "progress" | "output" | "error">;
  rendered: boolean;
  sizeBytes: number;
};

export const STATUS: Record<string, string> = {
  uploaded: "En cola",
  transcribing: "Transcribiendo",
  scening: "Creando escenas",
  stock: "Buscando imágenes y videos",
  ready: "Listo para editar",
  error: "Error",
};

const CREATING = ["uploaded", "transcribing", "scening", "stock"];
const RENDERING = ["queued", "bundling", "rendering"];
export const isCreating = (p: ProjectItem) => CREATING.includes(p.status);
export const isRendering = (p: ProjectItem) => RENDERING.includes(p.render?.status ?? "idle");
/** Anything still running in the background for this video. */
export const isWorking = (p: ProjectItem) => isCreating(p) || isRendering(p);

export function fmtBytes(b: number) {
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(b < 10 * 1024 ** 2 ? 1 : 0)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}

function fmt(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}

/** Video card used on the home page and on each channel page. */
export function ProjectCard({
  p,
  channelChip,
  deleting,
  onDelete,
}: {
  p: ProjectItem;
  channelChip?: { href: string; label: string } | null;
  deleting: boolean;
  onDelete: (p: ProjectItem) => void;
}) {
  const creating = isCreating(p);
  const r = p.render;
  const renderPct = Math.round((r?.progress ?? 0) * 100);
  return (
    <div className={`panel overflow-hidden group min-w-0 ${isWorking(p) ? "border-amber-400/40" : ""}`}>
      <Link href={`/proyectos/${p.id}`}>
        <div className="aspect-video bg-black/50 relative">
          {p.thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.thumb} alt="" className={`w-full h-full object-cover ${creating ? "opacity-60" : ""}`} />
          ) : (
            <div className="w-full h-full grid place-items-center text-white/20 text-4xl">{creating ? <Spinner /> : "▶"}</div>
          )}
          {p.duration > 0 && <span className="absolute bottom-2 right-2 text-xs bg-black/70 rounded px-1.5 py-0.5">{fmt(p.duration)}</span>}
          {isWorking(p) && (
            <span className="absolute top-2 left-2 text-[11px] bg-black/75 text-amber-300 rounded px-1.5 py-0.5 flex items-center gap-1.5">
              <Spinner small /> {creating ? "Creando" : "Renderizando"}
            </span>
          )}
        </div>
        <div className="p-3">
          <div className="font-medium truncate">{p.name}</div>

          {creating ? (
            <div className="mt-1.5">
              <div className="text-xs text-amber-300">
                {p.step ? `Paso ${p.step} de ${p.steps ?? 3} · ` : ""}
                {STATUS[p.status] ?? p.status}
              </div>
              <div className="flex gap-1 mt-1.5">
                {Array.from({ length: p.steps ?? 3 }, (_, i) => (
                  <div
                    key={i}
                    className={`h-1 flex-1 rounded ${i + 1 < (p.step ?? 0) ? "bg-amber-400" : i + 1 === p.step ? "bg-amber-400/60 animate-pulse" : "bg-white/10"}`}
                  />
                ))}
              </div>
              {p.statusMessage && <div className="text-[11px] text-white/45 mt-1.5 line-clamp-2">{p.statusMessage}</div>}
            </div>
          ) : (
            <div className="text-xs text-white/50 mt-1 flex flex-wrap gap-x-2 min-w-0">
              <span className={`shrink-0 ${p.status === "error" ? "text-red-400" : p.status === "ready" ? "text-emerald-400" : "text-amber-300"}`}>
                {STATUS[p.status] ?? p.status}
              </span>
              {p.scenes > 0 && <span className="shrink-0">· {p.scenes} escenas</span>}
              {!!p.pendingGoogle && (
                <span className="shrink-0 text-violet-300">
                  · {p.pendingGoogle} {p.pendingGoogle === 1 ? "espera" : "esperan"} imagen de Google
                </span>
              )}
              {!!p.missingMedia && (
                <span className="shrink-0 text-orange-300" title="Ninguna fuente encontró un recurso: complétalas en el editor">
                  · {p.missingMedia} sin medio
                </span>
              )}
            </div>
          )}
          {p.status === "error" && (
            <div className="text-[11px] text-red-300/80 mt-1 line-clamp-2" title={p.error}>
              {p.error ? `${p.error} · ` : ""}Abre el video para reintentar.
            </div>
          )}

          {r && r.status !== "idle" && (
            <div className="mt-2 text-xs">
              {r.status === "queued" && <span className="text-amber-300">En cola para render (otro video se está renderizando)</span>}
              {(r.status === "bundling" || r.status === "rendering") && (
                <>
                  <div className="flex justify-between text-amber-300">
                    <span>{r.status === "bundling" ? "Preparando render…" : "Renderizando MP4"}</span>
                    <span>{renderPct}%</span>
                  </div>
                  <div className="h-1.5 bg-white/10 rounded overflow-hidden mt-1">
                    <div className="h-full bg-amber-400 transition-all" style={{ width: `${renderPct}%` }} />
                  </div>
                </>
              )}
              {r.status === "error" && (
                <span className="text-red-400 line-clamp-2" title={r.error}>
                  Render falló{r.error ? `: ${r.error}` : ""}
                </span>
              )}
            </div>
          )}
        </div>
      </Link>
      {r?.status === "done" && r.output && (
        <div className="px-3 pb-2 -mt-1 flex items-center gap-2 text-xs">
          <span className="text-emerald-400">✓ MP4 listo</span>
          <a href={`${r.output}?download=${encodeURIComponent(mp4Name(p.name))}`} className="ml-auto btn !py-0.5 !px-2 text-xs">
            ⬇ Descargar
          </a>
        </div>
      )}
      {channelChip !== undefined && (
        <div className="px-3 -mt-1 pb-2">
          {channelChip ? (
            <Link href={channelChip.href} className="inline-block max-w-full truncate text-[11px] rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-white/70 hover:border-amber-400/60">
              {channelChip.label}
            </Link>
          ) : (
            <span className="inline-block text-[11px] rounded-full border border-dashed border-white/15 px-2 py-0.5 text-white/40">Sin canal</span>
          )}
        </div>
      )}
      <div className="px-3 pb-3 -mt-1 flex justify-between gap-2 text-xs text-white/40">
        <span className="truncate">
          {new Date(p.createdAt).toLocaleString()} · {fmtBytes(p.sizeBytes)}
        </span>
        <button
          onClick={() => onDelete(p)}
          disabled={deleting}
          className={`shrink-0 hover:text-red-400 ${deleting ? "text-red-400" : "opacity-0 group-hover:opacity-100"}`}
        >
          {deleting ? "Borrando…" : isWorking(p) ? "Cancelar y borrar" : "Borrar"}
        </button>
      </div>
    </div>
  );
}

function Spinner({ small }: { small?: boolean }) {
  return <span className={`inline-block rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin ${small ? "w-2.5 h-2.5" : "w-8 h-8"}`} />;
}

/** Confirm + DELETE /api/projects/<id>. Returns the freed bytes, or an error message. */
export async function deleteProjectRequest(p: ProjectItem, onStart?: () => void): Promise<{ ok: true; freed: number } | { ok: false; error: string } | null> {
  if (
    !confirm(
      `¿Borrar «${p.name}»?\n\nSe eliminará su carpeta con todos los archivos (${fmtBytes(p.sizeBytes)}): audio, recursos descargados y el MP4 exportado. No se puede deshacer.`,
    )
  )
    return null;
  onStart?.();
  const r = await fetch(`/api/projects/${p.id}`, { method: "DELETE" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) return { ok: false, error: String(d.error ?? r.status) };
  return { ok: true, freed: d.freedBytes ?? 0 };
}
