"use client";

import Link from "next/link";

export type ProjectItem = {
  id: string;
  name: string;
  channelId?: string;
  createdAt: string;
  status: string;
  statusMessage?: string;
  duration: number;
  scenes: number;
  thumb?: string;
  rendered: boolean;
  sizeBytes: number;
};

export const STATUS: Record<string, string> = {
  uploaded: "En cola",
  transcribing: "Transcribiendo",
  scening: "Creando escenas",
  stock: "Buscando stock",
  ready: "Listo para editar",
  error: "Error",
};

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
  return (
    <div className="panel overflow-hidden group min-w-0">
      <Link href={`/proyectos/${p.id}`}>
        <div className="aspect-video bg-black/50 relative">
          {p.thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.thumb} alt="" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full grid place-items-center text-white/20 text-4xl">▶</div>
          )}
          {p.duration > 0 && <span className="absolute bottom-2 right-2 text-xs bg-black/70 rounded px-1.5 py-0.5">{fmt(p.duration)}</span>}
        </div>
        <div className="p-3">
          <div className="font-medium truncate">{p.name}</div>
          <div className="text-xs text-white/50 mt-1 flex gap-2 min-w-0">
            <span className={`shrink-0 ${p.status === "error" ? "text-red-400" : p.status === "ready" ? "text-emerald-400" : "text-amber-300"}`}>
              {STATUS[p.status] ?? p.status}
            </span>
            {p.scenes > 0 && <span className="shrink-0">· {p.scenes} escenas</span>}
            {p.rendered && <span className="shrink-0">· MP4 listo</span>}
          </div>
        </div>
      </Link>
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
          {deleting ? "Borrando…" : "Borrar"}
        </button>
      </div>
    </div>
  );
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
