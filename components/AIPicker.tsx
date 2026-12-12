"use client";

import { useEffect, useState } from "react";
import { EFFORT_LABELS, cleanChoice, type AIChoice, type ModelOption } from "@/lib/ai-models";

const KEY = "mytake.ai";
type Models = { claude: ModelOption[]; codex: ModelOption[] };

let modelsPromise: Promise<Models> | null = null;
function loadModels() {
  modelsPromise ??= fetch("/api/ai/models")
    .then((r) => r.json() as Promise<Models>)
    .catch(() => {
      modelsPromise = null; // try again next time
      return { claude: [], codex: [] };
    });
  return modelsPromise;
}

/** Last engine/model/effort used (any page), so every AI task starts from the user's pick. */
export function savedAIChoice(): AIChoice {
  try {
    return cleanChoice(JSON.parse(localStorage.getItem(KEY) || "null") ?? { engine: "claude" });
  } catch {
    return { engine: "claude" };
  }
}
export function saveAIChoice(c: AIChoice) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {}
}

/**
 * Engine (Claude / Codex / sin IA) + model + effort. Models come from /api/ai/models (Codex: the
 * models your account lists). "Predeterminado" leaves the CLI's own default.
 */
export function AIPicker({
  value,
  onChange,
  allowNone = true,
  compact = false,
}: {
  value: AIChoice;
  onChange: (c: AIChoice) => void;
  allowNone?: boolean;
  compact?: boolean;
}) {
  const [models, setModels] = useState<Models | null>(null);
  useEffect(() => {
    let live = true;
    loadModels().then((m) => live && setModels(m));
    return () => {
      live = false;
    };
  }, []);

  const set = (c: AIChoice) => {
    const clean = cleanChoice(c);
    saveAIChoice(clean);
    onChange(clean);
  };
  const list = value.engine === "codex" ? (models?.codex ?? []) : value.engine === "claude" ? (models?.claude ?? []) : [];
  const model = list.find((m) => m.id === value.model);
  // Efforts: those of the chosen model; with the default model, the common ones.
  const efforts = model?.efforts ?? (value.engine === "codex" ? ["low", "medium", "high", "xhigh"] : ["low", "medium", "high", "xhigh", "max"]);
  const sel = compact ? "input !w-auto flex-1 min-w-0 !py-1 text-xs" : "input";

  const engines: [AIChoice["engine"], string][] = [
    ["claude", compact ? "Claude" : "Claude (tu sesión de Claude Code)"],
    ["codex", compact ? "Codex" : "Codex (tu sesión de Codex)"],
    ...(allowNone ? ([["none", compact ? "Sin IA" : "Sin IA (por frases y pausas)"]] as [AIChoice["engine"], string][]) : []),
  ];

  return (
    <div className={compact ? "flex gap-1.5" : "grid sm:grid-cols-3 gap-3"}>
      <label className={compact ? "contents" : "block min-w-0"}>
        {!compact && <span className="label">Motor</span>}
        <select className={sel} value={value.engine} onChange={(e) => set({ engine: e.target.value as AIChoice["engine"] })} title="Motor de IA">
          {engines.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      {value.engine !== "none" && (
        <>
          <label className={compact ? "contents" : "block min-w-0"}>
            {!compact && <span className="label">Modelo</span>}
            <select
              className={sel}
              value={value.model ?? ""}
              onChange={(e) => {
                const next = list.find((m) => m.id === e.target.value);
                // Keep the effort only if the new model supports it.
                const effort = value.effort && (!next || next.efforts.includes(value.effort)) ? value.effort : undefined;
                set({ ...value, model: e.target.value || undefined, effort });
              }}
              title="Modelo"
            >
              <option value="">Predeterminado{compact ? "" : " (el de tu sesión)"}</option>
              {list.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
              {/* A saved model no longer listed still shows up, so the select never lies. */}
              {value.model && !model && models && <option value={value.model}>{value.model}</option>}
            </select>
          </label>
          <label className={compact ? "contents" : "block min-w-0"}>
            {!compact && <span className="label">Effort (razonamiento)</span>}
            <select className={sel} value={value.effort ?? ""} onChange={(e) => set({ ...value, effort: e.target.value || undefined })} title="Effort">
              <option value="">{compact ? "Effort pred." : "Predeterminado"}</option>
              {efforts.map((e) => (
                <option key={e} value={e}>
                  {EFFORT_LABELS[e] ?? e}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
    </div>
  );
}
