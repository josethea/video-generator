"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import { isGoogleAsset, sourceLabel, type Highlight, type Scene } from "@/lib/types";
import { highlightsInScene } from "@/lib/highlights";

const NO_HIGHLIGHTS: Highlight[] = [];

/** Source the AI chose, plus what was actually used when the scene fell back to a backup. */
function sourceText(s: Scene) {
  const planned = `IA: ${sourceLabel(s.source!)}`;
  const a = s.asset;
  if (!a) return `${planned} · sin resultados`;
  if (isGoogleAsset(a)) return s.source!.provider === "google" ? planned : `${planned} → Google`;
  if (a.provider === "upload") return `${planned} → propio`;
  if (a.provider === "web") return `${planned} → web`;
  const used = sourceLabel({ provider: a.provider, type: a.type });
  return used === sourceLabel(s.source!) ? planned : `${planned} → ${used} (respaldo)`;
}

/** Memoized: the editor re-renders while playing, but this list only changes when its props do. */
export const SceneList = memo(function SceneList({
  scenes,
  highlights = NO_HIGHLIGHTS,
  selectedId,
  currentId,
  onSelect,
}: {
  scenes: Scene[];
  highlights?: Highlight[];
  selectedId?: string;
  currentId?: string;
  onSelect: (s: Scene) => void;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  // Count once per change instead of filtering all highlights for every scene on every render.
  const counts = useMemo(() => new Map(scenes.map((s) => [s.id, highlightsInScene(highlights, s).length])), [scenes, highlights]);
  useEffect(() => {
    if (currentId) refs.current[currentId]?.scrollIntoView({ block: "nearest" });
  }, [currentId]);

  return (
    <div className="overflow-y-auto">
      <div className="px-3 py-2 text-xs uppercase tracking-wide text-white/40 sticky top-0 bg-background z-10">
        {scenes.length} escenas
      </div>
      {scenes.map((s, i) => (
        <button
          key={s.id}
          ref={(el) => {
            refs.current[s.id] = el;
          }}
          onClick={() => onSelect(s)}
          className={`w-full text-left flex gap-2.5 px-3 py-2 border-l-2 ${
            s.id === selectedId ? "bg-white/10 border-amber-400" : s.id === currentId ? "bg-white/5 border-white/30" : "border-transparent hover:bg-white/5"
          }`}
        >
          <div className="w-24 shrink-0 aspect-video rounded bg-black/60 overflow-hidden relative">
            {s.asset?.thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={s.asset.thumb} alt="" className="w-full h-full object-cover" />
            ) : s.asset?.type === "video" ? (
              <video src={s.asset.src} muted preload="metadata" className="w-full h-full object-cover" />
            ) : (
              <div className={`w-full h-full grid place-items-center text-[10px] ${s.pendingGoogle ? "text-violet-300 bg-violet-500/10" : "text-orange-300 bg-orange-500/10"}`}>
                {s.pendingGoogle ? "Google" : "sin medio"}
              </div>
            )}
            {s.asset?.type === "video" && <span className="absolute bottom-0.5 right-1 text-[9px] bg-black/70 px-1 rounded">VID</span>}
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-white/40 flex items-center gap-1.5">
              <span>
                {i + 1} · {s.start.toFixed(1)}s · {(s.end - s.start).toFixed(1)}s
              </span>
              {(() => {
                const n = counts.get(s.id) ?? 0;
                return n > 0 ? (
                  <span
                    className="ml-auto rounded bg-amber-400/15 text-amber-300 px-1 text-[10px] leading-4"
                    title={`${n} texto${n === 1 ? "" : "s"} destacado${n === 1 ? "" : "s"}`}
                  >
                    T {n}
                  </span>
                ) : null;
              })()}
            </div>
            {s.pendingGoogle && !s.asset ? (
              <div className="text-[10px] text-violet-300">● Elegir en Google Imágenes</div>
            ) : !s.asset ? (
              <div className="text-[10px] text-orange-300">● Sin medio: búscalo o súbelo</div>
            ) : s.source ? (
              <div className="text-[10px] text-white/35">{sourceText(s)}</div>
            ) : null}
            <div className="text-xs leading-snug line-clamp-3 text-white/80">{s.text || <em className="text-white/30">silencio</em>}</div>
          </div>
        </button>
      ))}
    </div>
  );
});
