"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { VideoComposition, type CompositionProps } from "@/remotion/VideoComposition";
import { DEFAULT_LOOK, FPS, HEIGHT, WIDTH, type Highlight, type Project, type Scene } from "@/lib/types";
import { mergeWithNext, splitSceneAt, moveBoundary } from "@/lib/scenes";
import { reassignSceneIds } from "@/lib/highlights";
import { exportGoogleSearches, exportMissingSearches, missingMediaScenes, pendingGoogleScenes, sceneTargets } from "@/lib/google-batch";
import { SceneList } from "./SceneList";
import { SceneInspector } from "./SceneInspector";
import { Timeline } from "./Timeline";
import { SubtitleStylePanel } from "./SubtitleStylePanel";
import { BrandPanel } from "./BrandPanel";
import { MusicPanel } from "./MusicPanel";
import { LookPanel } from "./LookPanel";
import { HighlightsPanel } from "./HighlightsPanel";
import { ExportBar } from "./ExportBar";
import { Processing } from "./Processing";

type Tab = "scene" | "look" | "subs" | "brand" | "music";

export function Editor({ id }: { id: string }) {
  const [project, setProject] = useState<Project | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("scene");
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [time, setTime] = useState(0);
  const [zipBusy, setZipBusy] = useState(false);
  const [zipMsg, setZipMsg] = useState("");
  const zipInput = useRef<HTMLInputElement>(null);
  /** Which button opened the file picker: the Google scenes' ZIP or the no-media scenes' ZIP. */
  const zipKind = useRef<"google" | "missing">("google");
  const [zipBusyKind, setZipBusyKind] = useState<"google" | "missing" | null>(null);
  const playerRef = useRef<PlayerRef>(null);
  const dirty = useRef(false);
  const router = useRouter();

  const removeProject = async () => {
    if (!project) return;
    if (!confirm(`¿Borrar «${project.name}» y toda su carpeta (audio, recursos y MP4)? No se puede deshacer.`)) return;
    dirty.current = false;
    const r = await fetch(`/api/projects/${project.id}`, { method: "DELETE" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) return alert(`No se pudo borrar: ${d.error ?? r.status}`);
    router.push("/");
  };

  // Load, and poll while the pipeline runs
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      const r = await fetch(`/api/projects/${id}`, { cache: "no-store" });
      if (r.status === 404) return setNotFound(true);
      const p = (await r.json()) as Project;
      if (stop) return;
      if (!dirty.current) setProject(p);
      if (p.status !== "ready" && p.status !== "error") timer = setTimeout(load, 1500);
    };
    load();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id]);

  const reload = useCallback(async () => {
    const r = await fetch(`/api/projects/${id}`, { cache: "no-store" });
    const p = (await r.json()) as Project;
    setProject(p);
    if (p.status !== "ready" && p.status !== "error") setTimeout(reload, 1500);
  }, [id]);

  // Debounced autosave
  useEffect(() => {
    if (!project || !dirty.current) return;
    setSaveState("dirty");
    const t = setTimeout(async () => {
      setSaveState("saving");
      const { name, scenes, words, subtitles, brand, music, highlights, look } = project;
      const r = await fetch(`/api/projects/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, scenes, words, subtitles, brand, music, highlights, look }),
      });
      dirty.current = false;
      setSaveState(r.ok ? "saved" : "error");
    }, 700);
    return () => clearTimeout(t);
  }, [project, id]);

  const update = useCallback((fn: (p: Project) => Project) => {
    dirty.current = true;
    setProject((p) => (p ? fn(p) : p));
  }, []);

  /** Change the scenes and keep every highlight's sceneId pointing at the scene that contains it. */
  const updateScenes = useCallback(
    (fn: (p: Project) => Scene[]) =>
      update((p) => {
        const scenes = fn(p);
        return { ...p, scenes, highlights: reassignSceneIds(p.highlights ?? [], scenes) };
      }),
    [update],
  );

  const setHighlights = useCallback(
    (highlights: Highlight[]) => update((p) => ({ ...p, highlights: reassignSceneIds(highlights, p.scenes) })),
    [update],
  );

  const updateScene = useCallback(
    (sid: string, patch: Partial<Scene>) =>
      update((p) => ({
        ...p,
        // Giving a scene any asset resolves a pending Google Images slot.
        scenes: p.scenes.map((s) => (s.id === sid ? { ...s, ...patch, ...(patch.asset ? { pendingGoogle: false } : {}) } : s)),
      })),
    [update],
  );

  // Player time tracking
  useEffect(() => {
    const pl = playerRef.current;
    if (!pl) return;
    // The Player fires frameupdate from inside its own effects ~30 times per second. Setting state
    // right there chains renders of the whole editor into the Player's commit; on long projects that
    // trips React's "Maximum update depth exceeded". So: remember the frame and apply it on the next
    // animation frame, at most ~12 times per second while playing (seeks apply immediately).
    let raf = 0;
    let pending = -1;
    let lastApplied = 0;
    const apply = () => {
      raf = 0;
      lastApplied = performance.now();
      setTime(pending / FPS);
    };
    const onFrame = (e: { detail: { frame: number } }) => {
      pending = e.detail.frame;
      if (raf) return;
      const wait = Math.max(0, 80 - (performance.now() - lastApplied));
      raf = wait > 0 ? window.setTimeout(() => (raf = requestAnimationFrame(apply)), wait) : requestAnimationFrame(apply);
    };
    const onSeeked = (e: { detail: { frame: number } }) => {
      pending = e.detail.frame;
      requestAnimationFrame(apply);
    };
    pl.addEventListener("frameupdate", onFrame);
    pl.addEventListener("seeked", onSeeked);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(raf);
      pl.removeEventListener("frameupdate", onFrame);
      pl.removeEventListener("seeked", onSeeked);
    };
  }, [project?.status]);

  const seek = useCallback((t: number) => {
    playerRef.current?.seekTo(Math.max(0, Math.round(t * FPS)));
    setTime(t);
  }, []);

  const inputProps: CompositionProps | null = useMemo(
    () =>
      project
        ? {
            audio: project.audio,
            words: project.words,
            scenes: project.scenes,
            subtitles: project.subtitles,
            brand: project.brand,
            music: project.music,
            highlights: project.highlights ?? [],
            look: project.look ?? DEFAULT_LOOK,
          }
        : null,
    [project],
  );

  const selectFromList = useCallback(
    (s: Scene) => {
      setSelected(s.id);
      seek(s.start + 0.01);
    },
    [seek],
  );

  // Follow the playhead in the scene list when nothing was explicitly picked
  const current = project?.scenes.find((s) => time >= s.start && time < s.end);
  const selectedScene = project?.scenes.find((s) => s.id === selected) ?? current ?? project?.scenes[0];

  // Keyboard: space = play/pause
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        playerRef.current?.toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (notFound) return <main className="p-10 text-center text-white/60">Proyecto no encontrado.</main>;
  if (!project || !inputProps) return <main className="p-10 text-center text-white/40">Cargando…</main>;
  if (project.status !== "ready") return <Processing project={project} onRetry={reload} onDelete={removeProject} />;

  const durationInFrames = Math.max(1, Math.ceil(project.audio.duration * FPS));
  const pendingGoogle = pendingGoogleScenes(project.scenes);
  const missingMedia = missingMediaScenes(project.scenes);
  /** Jump to the next scene of the list after the selected one (wrapping around). */
  const goNextIn = (list: Scene[]) => {
    if (!list.length) return;
    const from = selectedScene ? selectedScene.start : -1;
    const next = list.find((s) => s.start > from) ?? list[0];
    setSelected(next.id);
    setTab("scene");
    seek(next.start + 0.01);
  };
  /** Jump to the next scene waiting for a Google image. */
  const goNextPending = () => goNextIn(pendingGoogle);
  /** Jump to the next scene no source found media for. */
  const goNextMissing = () => goNextIn(missingMedia);

  /**
   * Download [{ sceneId, searchTerm }] (sceneId = scene number) for the pending Google scenes or for
   * the scenes with no media.
   */
  const exportSearches = (kind: "google" | "missing") => {
    const items = kind === "google" ? exportGoogleSearches(project.scenes) : exportMissingSearches(project.scenes);
    const blob = new Blob([JSON.stringify(items, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(project.name || "proyecto").replace(/[^\w\-]+/g, "_")}-${kind === "google" ? "google" : "sin-medio"}-searches.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const pickZip = (kind: "google" | "missing") => {
    zipKind.current = kind;
    zipInput.current?.click();
  };

  /**
   * Upload a ZIP of images named by scene number and put each one in its scene. The no-media ZIP
   * only fills scenes that still have no media: it never replaces what another scene already has.
   */
  const importZip = async (file: File) => {
    const kind = zipKind.current;
    setZipBusy(true);
    setZipBusyKind(kind);
    setZipMsg("");
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("targets", JSON.stringify(sceneTargets(project.scenes)));
      if (kind === "missing") fd.set("only", JSON.stringify(missingMediaScenes(project.scenes).map((s) => s.id)));
      const r = await fetch(`/api/projects/${project.id}/import-zip`, { method: "POST", body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return setZipMsg(d.error || `Error ${r.status}`);
      const assigned = (d.assigned ?? []) as { sceneId: string; asset: Scene["asset"] }[];
      const bySid = new Map(assigned.map((x) => [x.sceneId, x.asset]));
      if (bySid.size) {
        update((p) => ({
          ...p,
          scenes: p.scenes.map((s) => {
            const asset = bySid.get(s.id);
            return asset ? { ...s, asset, mediaType: "image", pendingGoogle: false } : s;
          }),
        }));
      }
      const skipped = (d.skipped ?? []) as { name: string; reason: string }[];
      setZipMsg(
        (kind === "missing" ? "Sin medio: " : "Google: ") +
        `${bySid.size} ${bySid.size === 1 ? "imagen asignada" : "imágenes asignadas"}` +
          (skipped.length ? ` · ${skipped.length} omitida${skipped.length === 1 ? "" : "s"}: ${skipped.slice(0, 4).map((x) => `${x.name} (${x.reason})`).join("; ")}${skipped.length > 4 ? "…" : ""}` : ""),
      );
    } catch (e) {
      setZipMsg(`No se pudo importar: ${(e as Error).message}`);
    } finally {
      setZipBusy(false);
      setZipBusyKind(null);
      if (zipInput.current) zipInput.current.value = "";
    }
  };

  return (
    <div className="h-[calc(100vh-3.5rem)] flex flex-col">
      <div className="h-12 border-b border-white/10 flex items-center gap-3 px-4">
        <input
          className="bg-transparent text-base font-medium outline-none border-b border-transparent focus:border-amber-400 w-40 lg:w-80 min-w-0"
          value={project.name}
          onChange={(e) => update((p) => ({ ...p, name: e.target.value }))}
        />
        <span className="text-xs text-white/40 whitespace-nowrap truncate min-w-0">
          {saveState === "saved" ? "Guardado" : saveState === "saving" ? "Guardando…" : saveState === "error" ? "Error al guardar" : "Cambios sin guardar"}
          {project.sceneAIUsed ? ` · escenas: ${project.sceneAIUsed}` : ""}
          {` · ${(project.highlights ?? []).length} texto${(project.highlights ?? []).length === 1 ? "" : "s"} destacado${(project.highlights ?? []).length === 1 ? "" : "s"}`}
        </span>
        {pendingGoogle.length > 0 && (
          <div className="flex items-center gap-1.5 shrink-0 rounded-md border border-violet-400/30 bg-violet-500/10 pl-2 pr-1 py-0.5">
            <button
              className="text-xs text-violet-300 hover:text-violet-200 whitespace-nowrap"
              title={`${pendingGoogle.length} escena${pendingGoogle.length === 1 ? " espera" : "s esperan"} imagen de Google. Clic: ir a la siguiente.`}
              onClick={goNextPending}
            >
              {pendingGoogle.length} de Google →
            </button>
            <button className="btn !py-0.5 !px-1.5 text-xs whitespace-nowrap" onClick={() => exportSearches("google")} title="Descargar un JSON con sceneId y searchTerm de cada escena de Google pendiente">
              ⬇ JSON
            </button>
            <button
              className="btn !py-0.5 !px-1.5 text-xs whitespace-nowrap"
              disabled={zipBusy}
              onClick={() => pickZip("google")}
              title="Subir un ZIP con las imágenes de Google nombradas por número de escena (p. ej. 10.jpg)"
            >
              {zipBusyKind === "google" ? "Importando…" : "⬆ ZIP"}
            </button>
          </div>
        )}
        {missingMedia.length > 0 && (
          <div className="flex items-center gap-1.5 shrink-0 rounded-md border border-orange-400/30 bg-orange-500/10 pl-2 pr-1 py-0.5">
            <button
              className="text-xs text-orange-300 hover:text-orange-200 whitespace-nowrap"
              title="Ninguna fuente automática encontró (o pudo descargar) un recurso para estas escenas. Clic: ir a la siguiente."
              onClick={goNextMissing}
            >
              {missingMedia.length} escena{missingMedia.length === 1 ? "" : "s"} sin medio →
            </button>
            <button className="btn !py-0.5 !px-1.5 text-xs whitespace-nowrap" onClick={() => exportSearches("missing")} title="Descargar un JSON con sceneId y searchTerm de cada escena sin medio">
              ⬇ JSON
            </button>
            <button
              className="btn !py-0.5 !px-1.5 text-xs whitespace-nowrap"
              disabled={zipBusy}
              onClick={() => pickZip("missing")}
              title="Subir un ZIP con imágenes nombradas por número de escena (p. ej. 10.jpg). Solo se asignan a escenas que siguen sin medio."
            >
              {zipBusyKind === "missing" ? "Importando…" : "⬆ ZIP"}
            </button>
          </div>
        )}
        <input ref={zipInput} type="file" accept=".zip,application/zip" className="hidden" onChange={(e) => e.target.files?.[0] && importZip(e.target.files[0])} />
        {zipMsg && (
          <button className="text-xs text-white/60 truncate min-w-0 text-left" title={`${zipMsg} (clic para ocultar)`} onClick={() => setZipMsg("")}>
            {zipMsg}
          </button>
        )}
        <div className="ml-auto shrink-0 flex items-center gap-2">
          <ExportBar projectId={project.id} projectName={project.name} saving={saveState !== "saved"} />
          <button className="btn hover:text-red-400 hover:border-red-400/50" onClick={removeProject} title="Borrar proyecto y su carpeta">
            🗑
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-[200px_minmax(0,1fr)_300px] xl:grid-cols-[280px_minmax(0,1fr)_360px]">
        <SceneList
          scenes={project.scenes}
          highlights={project.highlights ?? []}
          selectedId={selectedScene?.id}
          currentId={current?.id}
          onSelect={selectFromList}
        />

        <div className="min-w-0 flex flex-col border-x border-white/10">
          <div className="flex-1 min-h-0 flex items-center justify-center p-4 bg-black/40">
            <div className="w-full max-w-[1100px] aspect-video">
              <Player
                ref={playerRef}
                component={VideoComposition}
                inputProps={inputProps}
                durationInFrames={durationInFrames}
                fps={FPS}
                compositionWidth={WIDTH}
                compositionHeight={HEIGHT}
                style={{ width: "100%", height: "100%" }}
                controls
                acknowledgeRemotionLicense
              />
            </div>
          </div>
          <Timeline
            project={project}
            time={time}
            selectedId={selectedScene?.id}
            onSeek={seek}
            onSelect={(sid) => setSelected(sid)}
            onMoveBoundary={(idx, t) => updateScenes((p) => moveBoundary(p.scenes, p.words, idx, t))}
            onSplit={() => updateScenes((p) => splitSceneAt(p.scenes, p.words, time, p.silences ?? []))}
            onMerge={() => selectedScene && updateScenes((p) => mergeWithNext(p.scenes, p.words, selectedScene.id))}
          />
        </div>

        <aside className="min-h-0 flex flex-col">
          <div className="flex border-b border-white/10 text-sm">
            {(
              [
                ["scene", "Escena"],
                ["look", "Estilo"],
                ["subs", "Subtítulos"],
                ["brand", "Marca"],
                ["music", "Música"],
              ] as [Tab, string][]
            ).map(([k, l]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`flex-1 py-2.5 ${tab === k ? "text-white border-b-2 border-amber-400" : "text-white/50 hover:text-white"}`}
              >
                {l}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            {tab === "scene" && selectedScene && (
              <SceneInspector
                key={selectedScene.id}
                project={project}
                scene={selectedScene}
                index={project.scenes.findIndex((s) => s.id === selectedScene.id)}
                onChange={(patch) => updateScene(selectedScene.id, patch)}
                onWordsChange={(words) => update((p) => ({ ...p, words }))}
                pendingGoogleLeft={pendingGoogle.length}
                onNextPending={goNextPending}
                missingLeft={missingMedia.length}
                onNextMissing={goNextMissing}
                highlightsSlot={
                  <HighlightsPanel
                    highlights={project.highlights ?? []}
                    scene={selectedScene}
                    time={time}
                    duration={project.audio.duration}
                    onChange={setHighlights}
                    onSeek={seek}
                  />
                }
                onRegenerate={async (from, ai) => {
                  dirty.current = false; // drop pending autosave so it can't restore old scenes
                  await fetch(`/api/projects/${project.id}/retry`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(ai ? { from, sceneAI: ai.engine, aiModel: ai.model ?? "", aiEffort: ai.effort ?? "" } : { from }),
                  });
                  reload();
                }}
              />
            )}
            {tab === "look" && (
              <LookPanel value={project.look ?? DEFAULT_LOOK} onChange={(look) => update((p) => ({ ...p, look }))} />
            )}
            {tab === "subs" && (
              <SubtitleStylePanel value={project.subtitles} onChange={(subtitles) => update((p) => ({ ...p, subtitles }))} />
            )}
            {tab === "brand" && <BrandPanel value={project.brand} onChange={(brand) => update((p) => ({ ...p, brand }))} />}
            {tab === "music" && (
              <MusicPanel projectId={project.id} value={project.music} onChange={(music) => update((p) => ({ ...p, music }))} />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
