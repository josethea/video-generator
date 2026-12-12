"use client";

import { useState } from "react";
import { FONTS, type Brand, type FontName } from "@/lib/types";
import { Color, Range } from "./SubtitleStylePanel";

export function BrandPanel({ value, onChange, standalone }: { value: Brand; onChange: (v: Brand) => void; standalone?: boolean }) {
  const [msg, setMsg] = useState("");
  const set = <K extends keyof Brand>(k: K, v: Brand[K]) => onChange({ ...value, [k]: v });

  const uploadLogo = async (file: File) => {
    const fd = new FormData();
    fd.set("file", file);
    fd.set("purpose", "logo");
    // Logos live in a shared folder so the brand preset keeps working across projects.
    const r = await fetch(`/api/projects/_brand/upload`, { method: "POST", body: fd });
    const d = await r.json();
    if (!r.ok) return setMsg(d.error);
    set("logo", d.url);
  };

  const savePreset = async () => {
    await fetch("/api/brand", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
    setMsg("Guardada como marca por defecto para nuevos videos.");
  };

  return (
    <div className="space-y-4 text-sm">
      <div>
        <label className="label">Logo / marca de agua</label>
        <div className="flex items-center gap-3">
          <div className="w-20 h-20 rounded bg-black/40 grid place-items-center overflow-hidden">
            {value.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={value.logo} alt="" className="max-w-full max-h-full object-contain" />
            ) : (
              <span className="text-xs text-white/30">sin logo</span>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="btn cursor-pointer">
              Subir logo
              <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0])} />
            </label>
            {value.logo && (
              <button className="btn" onClick={() => set("logo", undefined)}>
                Quitar
              </button>
            )}
          </div>
        </div>
      </div>
      <div>
        <label className="label">Posición del logo</label>
        <select className="input" value={value.logoPosition} onChange={(e) => set("logoPosition", e.target.value as Brand["logoPosition"])}>
          <option value="top-left">Arriba izquierda</option>
          <option value="top-right">Arriba derecha</option>
          <option value="bottom-left">Abajo izquierda</option>
          <option value="bottom-right">Abajo derecha</option>
        </select>
      </div>
      <Range label="Tamaño del logo" min={60} max={400} value={value.logoSize} onChange={(v) => set("logoSize", v)} suffix="px" />
      <Range label="Opacidad" min={0.1} max={1} step={0.05} value={value.logoOpacity} onChange={(v) => set("logoOpacity", v)} />
      <div className="grid grid-cols-2 gap-3">
        <Color label="Color de acento" value={value.accentColor} onChange={(v) => set("accentColor", v)} />
        <div>
          <label className="label">Fuente de títulos</label>
          <select className="input" value={value.fontFamily} onChange={(e) => set("fontFamily", e.target.value as FontName)}>
            {FONTS.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </div>
      </div>
      {!standalone && (
        <button className="btn w-full" onClick={savePreset}>
          Guardar como marca por defecto
        </button>
      )}
      {msg && <p className="text-xs text-emerald-400">{msg}</p>}
    </div>
  );
}
