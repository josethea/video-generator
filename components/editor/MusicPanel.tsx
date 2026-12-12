"use client";

import { useState } from "react";
import type { Music } from "@/lib/types";
import { Range } from "./SubtitleStylePanel";

export function MusicPanel({ projectId, value, onChange }: { projectId: string; value: Music; onChange: (v: Music) => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const upload = async (file: File) => {
    setBusy(true);
    const fd = new FormData();
    fd.set("file", file);
    fd.set("purpose", "music");
    const r = await fetch(`/api/projects/${projectId}/upload`, { method: "POST", body: fd });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) return setMsg(d.error);
    onChange({ ...value, src: d.url, name: d.name });
  };

  return (
    <div className="space-y-4 text-sm">
      <div>
        <label className="label">Pista de música</label>
        {value.src ? (
          <div className="space-y-2">
            <div className="text-amber-300 truncate">{value.name || "música"}</div>
            <audio src={value.src} controls className="w-full" />
            <button className="btn w-full" onClick={() => onChange({ ...value, src: undefined, name: undefined })}>
              Quitar música
            </button>
          </div>
        ) : (
          <p className="text-white/40 text-xs mb-2">Sin música. Usa pistas libres de derechos (p. ej. la biblioteca de audio de YouTube).</p>
        )}
        <label className="btn w-full mt-2 cursor-pointer">
          {busy ? "Subiendo…" : value.src ? "Cambiar pista" : "Subir pista"}
          <input type="file" accept="audio/*" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </label>
        {msg && <p className="text-xs text-red-400 mt-1">{msg}</p>}
      </div>
      <Range label="Volumen sin voz" min={0} max={1} step={0.01} value={value.volume} onChange={(v) => onChange({ ...value, volume: v })} />
      <Range label="Volumen mientras hablas (ducking)" min={0} max={1} step={0.01} value={value.duckVolume} onChange={(v) => onChange({ ...value, duckVolume: v })} />
      <p className="text-xs text-white/40">La música se repite en bucle hasta el final y baja automáticamente durante la narración.</p>
    </div>
  );
}
