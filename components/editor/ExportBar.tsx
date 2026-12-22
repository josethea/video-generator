"use client";

import { useCallback, useEffect, useState } from "react";
import type { RenderState } from "@/lib/types";

const ACTIVE: RenderState["status"][] = ["queued", "bundling", "rendering"];

/** render.json after a failed render also says how many parts are saved for resuming. */
type State = RenderState & { partsDone?: number; partsTotal?: number };

/** Renders run in their own process: the user can leave the editor and follow progress on the home page. */
export function ExportBar({ projectId, projectName, saving }: { projectId: string; projectName?: string; saving: boolean }) {
  const downloadName = mp4Name(projectName);
  const [state, setState] = useState<State>({ status: "idle", progress: 0 });
  const [err, setErr] = useState("");

  const poll = useCallback(async () => {
    const r = await fetch(`/api/projects/${projectId}/render`, { cache: "no-store" });
    const s = (await r.json()) as State;
    setState(s);
    return s;
  }, [projectId]);

  useEffect(() => {
    let stop = false;
    let t: ReturnType<typeof setTimeout>;
    const loop = async () => {
      const s = await poll();
      if (!stop && ACTIVE.includes(s.status)) t = setTimeout(loop, 1000);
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
    setState({ status: "queued", progress: 0 });
    const loop = async () => {
      const s = await poll();
      if (ACTIVE.includes(s.status)) setTimeout(loop, 1000);
    };
    setTimeout(loop, 800);
  };

  const busy = ACTIVE.includes(state.status);
  return (
    <div className="flex items-center gap-3 text-sm">
      {busy && (
        <div className="flex items-center gap-2 text-xs text-white/60">
          {state.status === "queued"
            ? "En cola para render…"
            : state.status === "bundling"
              ? `Preparando…${state.detail ? ` (${state.detail})` : ""}`
              : `Renderizando ${Math.round(state.progress * 100)}%${state.detail ? ` · ${state.detail}` : ""}`}
          <div className="w-32 h-1.5 bg-white/10 rounded overflow-hidden">
            <div className="h-full bg-amber-400 transition-all" style={{ width: `${Math.round(state.progress * 100)}%` }} />
          </div>
        </div>
      )}
      {state.status === "error" && <span className="text-xs text-red-400 max-w-80 truncate" title={state.error}>Render falló: {state.error}</span>}
      {err && <span className="text-xs text-red-400">{err}</span>}
      {state.status === "done" && state.output && (
        <a className="btn" href={`${state.output}?download=${encodeURIComponent(downloadName)}`}>
          ⬇ Descargar MP4
        </a>
      )}
      <button className="btn-primary" onClick={start} disabled={busy || saving}>
        {state.status === "done"
          ? "Volver a exportar"
          : state.status === "error" && state.partsDone
            ? `Reanudar render (${state.partsDone} de ${state.partsTotal} partes hechas)`
            : "Exportar MP4 1080p"}
      </button>
    </div>
  );
}

/** File name for a downloaded MP4: the project name, safe for every OS. */
export function mp4Name(name?: string) {
  const base = (name ?? "").normalize("NFC").replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  return `${base || "video"}.mp4`;
}
