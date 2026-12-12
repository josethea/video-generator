"use client";

import { useEffect, useState } from "react";
import { normalizeDomain } from "@/lib/blocked-domains";

type Cfg = { defaults: string[]; extra: string[]; allowed: string[] };

/**
 * Domains whose images are skipped by the automatic web search (Brave) and refused when importing
 * by URL: stock and news agencies whose photos are almost always copyrighted.
 */
export function BlockedDomainsPanel() {
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [input, setInput] = useState("");
  const [err, setErr] = useState("");
  const [state, setState] = useState<"" | "saving" | "saved">("");

  useEffect(() => {
    fetch("/api/blocked-domains")
      .then((r) => r.json())
      .then(setCfg);
  }, []);

  const save = async (next: Cfg) => {
    setCfg(next);
    setState("saving");
    const r = await fetch("/api/blocked-domains", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ extra: next.extra, allowed: next.allowed }),
    });
    setCfg(await r.json());
    setState("saved");
  };

  if (!cfg) return <div className="text-white/40 text-sm">Cargando…</div>;

  const add = () => {
    const items = input.split(/[\s,]+/).filter(Boolean);
    const ok = items.map(normalizeDomain).filter((d): d is string => !!d);
    if (!ok.length) return setErr("Escribe un dominio, por ejemplo: ejemplo.com");
    setErr(items.length > ok.length ? "Algunos no parecían dominios y se ignoraron." : "");
    setInput("");
    void save({ ...cfg, extra: [...new Set([...cfg.extra, ...ok])] });
  };
  const toggleDefault = (d: string) =>
    save({ ...cfg, allowed: cfg.allowed.includes(d) ? cfg.allowed.filter((x) => x !== d) : [...cfg.allowed, d] });

  return (
    <div className="space-y-3 text-sm">
      <p className="text-white/50 text-xs leading-relaxed">
        Las imágenes alojadas en estos dominios (y sus subdominios) se descartan en la búsqueda automática de la web y no se
        pueden importar por URL: son bancos de imágenes y agencias con fotos con derechos de autor.
      </p>
      <div className="flex gap-1.5">
        <input
          className="input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="dominio.com (puedes pegar varios)"
        />
        <button className="btn" onClick={add} disabled={!input.trim()}>
          Añadir
        </button>
      </div>
      {err && <p className="text-[11px] text-amber-300">{err}</p>}

      {cfg.extra.length > 0 && (
        <div>
          <div className="label">Añadidos por ti</div>
          <div className="flex flex-wrap gap-1.5">
            {cfg.extra.map((d) => (
              <span key={d} className="inline-flex items-center gap-1 rounded-full border border-red-400/40 bg-red-500/10 px-2 py-0.5 text-xs">
                {d}
                <button
                  className="text-white/50 hover:text-white"
                  title="Quitar"
                  onClick={() => save({ ...cfg, extra: cfg.extra.filter((x) => x !== d) })}
                >
                  ✕
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      <div>
        <div className="label">Incluidos por defecto (clic para permitir o volver a bloquear)</div>
        <div className="flex flex-wrap gap-1.5">
          {cfg.defaults.map((d) => {
            const allowed = cfg.allowed.includes(d);
            return (
              <button
                key={d}
                onClick={() => toggleDefault(d)}
                className={`rounded-full border px-2 py-0.5 text-xs ${
                  allowed ? "border-white/15 text-white/35 line-through" : "border-red-400/30 bg-red-500/5 text-white/75"
                }`}
                title={allowed ? "Permitido: clic para bloquear" : "Bloqueado: clic para permitir"}
              >
                {d}
              </button>
            );
          })}
        </div>
      </div>
      <div className="text-[11px] text-white/40 h-4">{state === "saving" ? "Guardando…" : state === "saved" ? "Guardado ✓" : ""}</div>
    </div>
  );
}
