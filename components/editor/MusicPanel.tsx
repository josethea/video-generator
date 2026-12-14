"use client";

import { useState } from "react";
import { musicTracks, type Music, type MusicTrack } from "@/lib/types";
import { TrackOrderList, fmtDuration, moveItem, playlistHint } from "@/components/TrackOrderList";
import { Range } from "./SubtitleStylePanel";

export function MusicPanel({ projectId, value, onChange }: { projectId: string; value: Music; onChange: (v: Music) => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const tracks = musicTracks(value);
  const setTracks = (t: MusicTrack[]) => onChange({ ...value, tracks: t, src: undefined, name: undefined });

  /** Upload one or more tracks, appended to the end of the list in the order picked. */
  const upload = async (files: File[]) => {
    setBusy(true);
    setMsg("");
    const added: MusicTrack[] = [];
    for (const file of files) {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("purpose", "music");
      const r = await fetch(`/api/projects/${projectId}/upload`, { method: "POST", body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setMsg(`${file.name}: ${d.error ?? r.status}`);
        continue;
      }
      added.push({ src: d.url, name: d.name, duration: Number(d.duration) || 0 });
    }
    setBusy(false);
    if (added.length) setTracks([...tracks, ...added]);
  };

  return (
    <div className="space-y-4 text-sm">
      <div>
        <label className="label">Pistas de música</label>
        <TrackOrderList
          rows={tracks.map((t, i) => ({
            key: `${i}-${t.src}`,
            label: t.name || "música",
            sub: fmtDuration(t.duration),
            extra: (
              <div className="mt-1">
                {open === i ? (
                  <audio src={t.src} controls autoPlay className="w-full h-8" />
                ) : (
                  <button className="text-xs text-white/40 hover:text-white" onClick={() => setOpen(i)}>▶ Escuchar</button>
                )}
              </div>
            ),
          }))}
          onMove={(i, d) => {
            setOpen(null);
            setTracks(moveItem(tracks, i, d));
          }}
          onRemove={(i) => {
            setOpen(null);
            setTracks(tracks.filter((_, j) => j !== i));
          }}
        />
        <p className="text-white/40 text-xs mt-2">
          {tracks.length ? playlistHint(tracks.length) : "Sin música. Usa pistas libres de derechos (p. ej. la biblioteca de audio de YouTube)."}
        </p>
        <label className="btn w-full mt-2 cursor-pointer">
          {busy ? "Subiendo…" : tracks.length ? "Añadir pistas" : "Subir pistas"}
          <input
            type="file"
            accept="audio/*"
            multiple
            className="hidden"
            disabled={busy}
            onChange={(e) => {
              const f = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (f.length) upload(f);
            }}
          />
        </label>
        {msg && <p className="text-xs text-red-400 mt-1">{msg}</p>}
      </div>
      <Range label="Volumen sin voz" min={0} max={1} step={0.01} value={value.volume} onChange={(v) => onChange({ ...value, volume: v })} />
      <Range label="Volumen mientras hablas (ducking)" min={0} max={1} step={0.01} value={value.duckVolume} onChange={(v) => onChange({ ...value, duckVolume: v })} />
      <p className="text-xs text-white/40">La música baja automáticamente durante la narración y hace un fundido corto en cada cambio de pista.</p>
    </div>
  );
}
