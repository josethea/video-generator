"use client";

import type { ReactNode } from "react";

export type TrackRow = { key: string; label: string; sub?: string; extra?: ReactNode };

/** Move item i one step up (-1) or down (+1). */
export function moveItem<T>(list: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** Numbered music playlist with ↑ ↓ ✕ controls (wizard and editor). */
export function TrackOrderList({ rows, onMove, onRemove }: { rows: TrackRow[]; onMove: (i: number, dir: -1 | 1) => void; onRemove: (i: number) => void }) {
  if (!rows.length) return null;
  return (
    <ol className="space-y-1.5">
      {rows.map((r, i) => (
        <li key={r.key} className="rounded border border-white/10 bg-white/[0.03] px-2 py-1.5 text-sm">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-5 shrink-0 text-center text-xs text-amber-300">{i + 1}</span>
            <span className="truncate flex-1 min-w-0" title={r.label}>{r.label}</span>
            {r.sub && <span className="shrink-0 text-xs text-white/40">{r.sub}</span>}
            <button type="button" className="shrink-0 px-1 text-white/50 hover:text-white disabled:opacity-20" disabled={i === 0} onClick={() => onMove(i, -1)} title="Subir">↑</button>
            <button type="button" className="shrink-0 px-1 text-white/50 hover:text-white disabled:opacity-20" disabled={i === rows.length - 1} onClick={() => onMove(i, 1)} title="Bajar">↓</button>
            <button type="button" className="shrink-0 px-1 text-white/50 hover:text-red-400" onClick={() => onRemove(i)} title="Quitar">✕</button>
          </div>
          {r.extra}
        </li>
      ))}
    </ol>
  );
}

export function fmtDuration(s: number) {
  if (!(s > 0)) return "";
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}

/** Explains the order rule under a playlist. */
export function playlistHint(n: number) {
  if (n === 0) return "Sin música.";
  if (n === 1) return "La pista se repite en bucle hasta el final del video.";
  return `Suenan en este orden (${Array.from({ length: Math.min(n, 4) }, (_, i) => i + 1).join(" → ")}${n > 4 ? " → …" : ""}) y la lista se repite hasta el final.`;
}
