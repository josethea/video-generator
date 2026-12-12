"use client";

import { getAudioData, getWaveformPortion } from "@remotion/media-utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { HIGHLIGHT_LABELS, type Project } from "@/lib/types";
import { HIGHLIGHT_COLORS } from "./HighlightsPanel";

export function Timeline({
  project,
  time,
  selectedId,
  onSeek,
  onSelect,
  onMoveBoundary,
  onSplit,
  onMerge,
}: {
  project: Project;
  time: number;
  selectedId?: string;
  onSeek: (t: number) => void;
  onSelect: (id: string) => void;
  onMoveBoundary: (idx: number, t: number) => void;
  onSplit: () => void;
  onMerge: () => void;
}) {
  const duration = Math.max(0.1, project.audio.duration);
  const [pps, setPps] = useState(40); // pixels per second
  const [bars, setBars] = useState<number[]>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const width = duration * pps;

  // Waveform (computed once per audio file)
  useEffect(() => {
    let off = false;
    getAudioData(project.audio.src)
      .then((data) => {
        if (off) return;
        const n = Math.min(4000, Math.ceil(duration * 10));
        setBars(getWaveformPortion({ audioData: data, startTimeInSeconds: 0, durationInSeconds: duration, numberOfSamples: n }).map((b) => b.amplitude));
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [project.audio.src, duration]);

  // Keep the playhead visible while playing
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const x = time * pps;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = Math.max(0, x - 80);
  }, [time, pps]);

  // Latest callbacks, so the memoized track below doesn't depend on the parent's inline functions.
  const cb = useRef({ onSeek, onSelect, onMoveBoundary });
  useEffect(() => {
    cb.current = { onSeek, onSelect, onMoveBoundary };
  });

  const tAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.min(duration, Math.max(0, (clientX - r.left) / pps));
  };

  const dragBoundary = (idx: number) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const move = (ev: PointerEvent) => cb.current.onMoveBoundary(idx, tAt(ev.clientX));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const max = Math.max(0.01, ...bars);
  const tickEvery = pps >= 60 ? 1 : pps >= 25 ? 5 : pps >= 10 ? 10 : 30;

  const highlights = project.highlights;
  const scenes = project.scenes;
  // Everything except the playhead: rebuilt only when scenes, highlights, zoom, selection or waveform change,
  // not on every playback tick (long projects have hundreds of scenes and thousands of waveform bars).
  const track_ = useMemo(
    () => (
      <>
          {/* ruler */}
          <div className="absolute inset-x-0 top-0 h-4 text-[9px] text-white/40">
            {Array.from({ length: Math.floor(duration / tickEvery) + 1 }, (_, i) => (
              <span key={i} className="absolute top-0 border-l border-white/20 pl-0.5" style={{ left: i * tickEvery * pps }}>
                {fmt(i * tickEvery)}
              </span>
            ))}
          </div>

          {/* highlight markers (textos destacados) */}
          <div className="absolute inset-x-0 top-[15px] h-[5px] z-10">
            {(highlights ?? []).map((h) => (
              <div
                key={h.id}
                title={`${HIGHLIGHT_LABELS[h.kind]}: ${h.text || h.items?.map((i) => i.label).join(", ") || ""}`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const sc = scenes.find((s) => h.start >= s.start && h.start < s.end);
                  if (sc) cb.current.onSelect(sc.id);
                  cb.current.onSeek(h.start + 0.01);
                }}
                className="absolute top-0 h-full rounded-sm cursor-pointer opacity-85 hover:opacity-100 hover:h-[7px]"
                style={{ left: h.start * pps, width: Math.max(3, (h.end - h.start) * pps), background: HIGHLIGHT_COLORS[h.kind] }}
              />
            ))}
          </div>

          {/* scenes */}
          <div className="absolute inset-x-0 top-5 h-16">
            {scenes.map((s, i) => (
              <div
                key={s.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  cb.current.onSelect(s.id);
                  cb.current.onSeek(tAt(e.clientX));
                }}
                className={`absolute top-0 h-full overflow-hidden rounded-sm border ${s.id === selectedId ? "border-amber-400" : "border-white/20"}`}
                style={{
                  left: s.start * pps,
                  width: Math.max(2, (s.end - s.start) * pps - 1),
                  backgroundImage: s.asset?.thumb ? `url(${s.asset.thumb})` : undefined,
                  backgroundSize: "auto 100%",
                  backgroundRepeat: "repeat-x",
                  backgroundColor: "#1d2030",
                }}
              >
                <span className="absolute bottom-0 left-0 right-0 bg-black/60 text-[10px] px-1 truncate">
                  {i + 1}. {s.text}
                </span>
              </div>
            ))}
            {scenes.slice(0, -1).map((s, i) => (
              <div
                key={`b-${s.id}`}
                onPointerDown={dragBoundary(i)}
                className="absolute top-[-4px] bottom-[-4px] w-2 -ml-1 cursor-ew-resize z-10 group"
                style={{ left: s.end * pps }}
              >
                <div className="mx-auto w-0.5 h-full bg-white/40 group-hover:bg-amber-400" />
              </div>
            ))}
          </div>

          {/* waveform */}
          <svg className="absolute left-0 bottom-1 h-10" width={width} preserveAspectRatio="none" viewBox={`0 0 ${bars.length || 1} 100`}>
            {bars.map((b, i) => {
              const h = Math.max(2, (b / max) * 100);
              return <rect key={i} x={i} y={50 - h / 2} width={0.7} height={h} fill="rgba(255,214,10,0.45)" />;
            })}
          </svg>

      </>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scenes, highlights, pps, selectedId, bars, duration, tickEvery, max],
  );

  return (
    <div className="border-t border-white/10 bg-[#0c0d13] select-none">
      <div className="flex items-center gap-2 px-3 h-9 text-xs whitespace-nowrap overflow-hidden">
        <span className="font-mono text-white/70 w-28 shrink-0">
          {fmt(time)} / {fmt(duration)}
        </span>
        <button className="btn py-0.5" onClick={onSplit} title="Divide la escena en la posición del cursor">
          ✂ Dividir aquí
        </button>
        <button className="btn py-0.5" onClick={onMerge} title="Une la escena seleccionada con la siguiente">
          ⧉ Unir con siguiente
        </button>
        <span className="text-white/30 ml-2 hidden 2xl:inline">Arrastra los bordes entre escenas; se ajustan a la palabra más cercana.</span>
        <label className="ml-auto flex items-center gap-2 text-white/50">
          Zoom
          <input type="range" min={5} max={150} value={pps} onChange={(e) => setPps(+e.target.value)} />
        </label>
      </div>
      <div ref={scroller} className="overflow-x-auto overflow-y-hidden">
        <div
          ref={track}
          className="relative h-[130px] cursor-text"
          style={{ width }}
          onPointerDown={(e) => onSeek(tAt(e.clientX))}
        >
          {track_}
          {/* playhead */}
          <div className="absolute top-0 bottom-0 w-px bg-red-500 pointer-events-none z-20" style={{ left: time * pps }} />
        </div>
      </div>
    </div>
  );
}

function fmt(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toFixed(1).padStart(4, "0")}`;
}
