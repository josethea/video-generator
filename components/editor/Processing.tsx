"use client";

import Link from "next/link";
import { useState } from "react";
import { AIPicker } from "@/components/AIPicker";
import type { AIChoice } from "@/lib/ai-models";
import type { Project } from "@/lib/types";

const STEPS: [Project["status"], string][] = [
  ["transcribing", "Transcribir con Whisper"],
  ["scening", "Dividir en escenas"],
  ["stock", "Buscar imágenes y videos"],
  ["ready", "Listo para editar"],
];

export function Processing({ project, onRetry, onDelete }: { project: Project; onRetry: () => void; onDelete: () => void }) {
  const order = STEPS.map((s) => s[0]);
  const currentIdx = project.status === "uploaded" ? -1 : order.indexOf(project.status);
  const [ai, setAI] = useState<AIChoice>({ engine: project.sceneAI, model: project.aiModel, effort: project.aiEffort });

  const retry = async (from?: string) => {
    await fetch(`/api/projects/${project.id}/retry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from, sceneAI: ai.engine, aiModel: ai.model ?? "", aiEffort: ai.effort ?? "" }),
    });
    onRetry();
  };

  return (
    <main className="max-w-xl mx-auto p-10">
      <h1 className="text-xl font-semibold mb-1">{project.name}</h1>
      <p className="text-white/50 text-sm mb-3">
        Estamos armando tu video en segundo plano. No hace falta dejar esta página abierta: sigue su avance en el inicio.
      </p>
      <div className="flex gap-2 mb-6 text-sm">
        <Link href="/" className="btn">← Volver al inicio</Link>
        <Link href="/proyectos/nuevo" className="btn">+ Crear otro video</Link>
      </div>
      <ol className="space-y-3">
        {STEPS.map(([key, label], i) => {
          const done = project.status !== "error" && currentIdx > i;
          const active = project.status !== "error" && currentIdx === i;
          return (
            <li key={key} className="flex items-center gap-3">
              <span
                className={`w-6 h-6 rounded-full grid place-items-center text-xs ${
                  done ? "bg-emerald-500 text-black" : active ? "bg-amber-400 text-black animate-pulse" : "bg-white/10 text-white/40"
                }`}
              >
                {done ? "✓" : i + 1}
              </span>
              <span className={done || active ? "" : "text-white/40"}>{label}</span>
            </li>
          );
        })}
      </ol>
      {project.statusMessage && project.status !== "error" && <p className="mt-6 text-sm text-amber-300">{project.statusMessage}</p>}
      {project.words.length > 0 && project.status !== "error" && (
        <p className="mt-2 text-xs text-white/40">{project.words.length} palabras transcritas.</p>
      )}
      {project.status === "error" && (
        <div className="mt-6 panel p-4 space-y-3">
          <p className="text-red-400 text-sm whitespace-pre-wrap">{project.error}</p>
          <div>
            <div className="text-xs text-white/50 mb-1">IA para las escenas</div>
            <AIPicker value={ai} onChange={setAI} compact />
          </div>
          <div className="flex gap-2">
            <button className="btn-primary" onClick={() => retry()}>
              Reintentar
            </button>
            <button className="btn" onClick={() => retry("transcribe")}>
              Reintentar desde la transcripción
            </button>
          </div>
        </div>
      )}
      <button className="btn mt-8 text-white/50 hover:text-red-400" onClick={onDelete}>
        Cancelar y borrar proyecto
      </button>
    </main>
  );
}
