"use client";

import { useCallback, useEffect, useState } from "react";
import type { RenderState } from "@/lib/types";

export function ExportBar({ projectId, saving }: { projectId: string; saving: boolean }) {
  const [state, setState] = useState<RenderState>({ status: "idle", progress: 0 });
  const [err, setErr] = useState("");

  const poll = useCallback(async () => {
    const r = await fetch(`/api/projects/${projectId}/render`, { cache: "no-store" });
    const s = (await r.json()) as RenderState;
    setState(s);
    return s;
  }, [projectId]);

  useEffect(() => {
    let stop = false;
    let t: ReturnType<typeof setTimeout>;
    const loop = async () => {
      const s = await poll();
      if (!stop && (s.status === "bundling" || s.status === "rendering")) t = setTimeout(loop, 1000);
    };
    loop();
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [poll]);

  const start = async () => {
    setErr("");
    const r = await fetch(`/api/projects/${projectId}/render`, { method: "POST" });
    if (!r.ok) return setErr((await r.json()).error);
    setState({ status: "bundling", progress: 0 });
    const loop = async () => {
      const s = await poll();
      if (s.status === "bundling" || s.status === "rendering") setTimeout(loop, 1000);
    };
    setTimeout(loop, 800);
  };

  const busy = state.status === "bundling" || state.status === "rendering";
  return (
    <div className="flex items-center gap-3 text-sm">
      {busy && (
        <div className="flex items-center gap-2 text-xs text-white/60">
          {state.status === "bundling" ? "Preparando…" : `Renderizando ${Math.round(state.progress * 100)}%`}
          <div className="w-32 h-1.5 bg-white/10 rounded overflow-hidden">
            <div className="h-full bg-amber-400 transition-all" style={{ width: `${Math.round(state.progress * 100)}%` }} />
          </div>
        </div>
      )}
      {state.status === "error" && <span className="text-xs text-red-400 max-w-80 truncate" title={state.error}>Render falló: {state.error}</span>}
      {err && <span className="text-xs text-red-400">{err}</span>}
      {state.status === "done" && state.output && (
        <a className="btn" href={`${state.output}?download=1`}>
          ⬇ Descargar MP4
        </a>
      )}
      <button className="btn-primary" onClick={start} disabled={busy || saving}>
        {state.status === "done" ? "Volver a exportar" : "Exportar MP4 1080p"}
      </button>
    </div>
  );
}
