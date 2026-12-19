import "server-only";
import { ProjectGoneError, listProjects, projectDir, readProject, updateProject, urlToPath } from "./store";
import { withSlot } from "./slots";
import { transcribe, probeDuration, wavPath } from "./whisper";
import { detectSilences, snapWordsToSilences } from "./silences";
import fs from "node:fs/promises";
import { splitWithAI } from "./scenes-ai";
import { alignScript } from "./script-align";
import { applyStyleRotation, fallbackSplit, scenesFromWordRanges } from "./scenes";
import { buildHighlights, heuristicHighlights } from "./highlights";
import { downloadAsset, searchStock, stockConfigured } from "./stock";
import { PROVIDER_NAMES, type StockProvider } from "./ratelimit";
import { AbortError } from "./run";
import { availableSources, fallbackChain, heuristicSource, queryVariants, resolveSource, type StockStep } from "./source-choice";
import { DEFAULT_PRESET, type Asset, type Project, type Scene, type SourceProvider } from "./types";

// Shared across Next dev hot reloads.
const g = globalThis as unknown as { __mytakePipelines?: Map<string, AbortController> };
const running = (g.__mytakePipelines ??= new Map<string, AbortController>());

/** How long a stock search may wait for a free slot before we report "waiting for quota". */
const PIPELINE_MAX_WAIT_MS = 90_000;
const MAX_SEARCHES_PER_SCENE = 3;
const STOCK_WORKERS = 2;
/** AI CLI sessions splitting scenes at the same time (each is a claude/codex process). */
const SCENE_AI_SLOTS = 2;

/** Thrown when every provider is out of quota; the pipeline sleeps until retryAt. */
class AllProvidersBlocked extends Error {
  constructor(
    public retryAt: number,
    public detail: string,
  ) {
    super(detail);
  }
}

function setStatus(id: string, status: Project["status"], statusMessage?: string) {
  return updateProject(id, (p) => {
    p.status = status;
    p.statusMessage = statusMessage;
    if (status !== "error") p.error = undefined;
  });
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new AbortError());
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new AbortError());
      },
      { once: true },
    );
  });
}

export type SceneStockResult = { asset?: Asset; alternatives: Asset[]; usedStep?: StockStep };

/** Providers searched with the scene's specific query (proper names) rather than the English keywords. */
const SPECIFIC: StockProvider[] = ["openverse", "wikimedia", "brave"];

/**
 * Fill one scene from the source the AI chose for it, with as few API calls as possible:
 *   1) chosen source, main query; 2) chosen source, another query;
 *   3) only if that found nothing (or it is out of quota): the next backup of fallbackChain.
 * At most 3 searches, each against ONE provider. Google scenes never reach here (see pendingGoogle):
 * Google has no image API for new customers and its results must not be scraped.
 */
export async function findStockForScene(
  projectId: string,
  scene: Scene,
  available: SourceProvider[],
  signal?: AbortSignal,
): Promise<SceneStockResult> {
  const kw = scene.keywords.filter(Boolean);
  const kw1 = kw.slice(0, 2).join(" ");
  const kw2 = kw[2] ?? kw[1] ?? "";
  const chosen = scene.source ?? { provider: "pexels", type: scene.mediaType };
  const chain = fallbackChain(chosen, available);
  if (!chain.length) return { alternatives: [] };

  /** Specific providers search the proper-name query, then a shorter one; stock, the English keywords. */
  const queries = (st: StockStep) =>
    (SPECIFIC.includes(st.provider) && scene.query ? [...queryVariants(scene.query).slice(0, 2), kw1] : [kw1, kw2]).filter(
      (q, i, a) => q && a.indexOf(q) === i,
    );

  const attempts: { step: StockStep; q: string }[] = [];
  const [first, ...backups] = chain;
  for (const q of queries(first)) attempts.push({ step: first, q });
  for (const b of backups) {
    const q = queries(b)[0];
    if (q) attempts.push({ step: b, q });
  }

  const blocked = new Map<string, number>(); // provider -> retryAt
  let searches = 0;
  for (const a of attempts) {
    if (searches >= MAX_SEARCHES_PER_SCENE) break;
    if (blocked.has(a.step.provider)) continue;
    if (signal?.aborted) throw new AbortError();
    searches++;
    // 5 per search: the best match goes to the scene, the next 4 stay as alternatives to review.
    const res = await searchStock(a.q, a.step.type, 5, [a.step.provider], { maxWaitMs: PIPELINE_MAX_WAIT_MS });
    for (const b of res.blocked) blocked.set(b.provider, b.retryAt);
    if (res.results.length) {
      // Piece k of a split scene starts at the k-th result: the same clip doesn't repeat back to back.
      const off = scene.splitPart ? scene.splitPart % res.results.length : 0;
      const ordered = [...res.results.slice(off), ...res.results.slice(0, off)];
      for (const candidate of ordered.slice(0, 3)) {
        try {
          const asset = await downloadAsset(projectId, candidate);
          return { asset, alternatives: res.results.slice(0, 8), usedStep: a.step };
        } catch (e) {
          if (e instanceof ProjectGoneError) throw e;
          console.warn("[pipeline] download failed", (e as Error).message);
        }
      }
    }
  }
  // Every provider we could have used is out of quota: wait instead of skipping the scene.
  const providers = new Set(attempts.slice(0, MAX_SEARCHES_PER_SCENE).map((a) => a.step.provider));
  if (providers.size && [...providers].every((p) => blocked.has(p))) {
    const retryAt = Math.min(...blocked.values());
    throw new AllProvidersBlocked(retryAt, [...blocked.keys()].map((p) => PROVIDER_NAMES[p as StockProvider]).join(" y ") + " sin cupo");
  }
  return { alternatives: [] };
}

/**
 * Google scenes stay for the user to paste the image, but get suggestions meanwhile: the same
 * specific query on Wikimedia (and Brave when configured). Nothing is assigned; quota problems are ignored.
 */
async function googleSuggestions(scene: Scene, available: SourceProvider[]): Promise<Asset[]> {
  const providers = (["wikimedia", "brave"] as const).filter((p) => available.includes(p));
  if (!providers.length) return [];
  // Up to 3 searches: the query, a shorter one, the English keywords; stop at the first with results.
  const tries = [...queryVariants(scene.query).slice(0, 2), scene.keywords.slice(0, 2).join(" ")].filter((q, i, a) => q && a.indexOf(q) === i);
  for (const q of tries.slice(0, 3)) {
    const res = await searchStock(q, "image", 5, [...providers], { maxWaitMs: PIPELINE_MAX_WAIT_MS }).catch(() => null);
    if (res?.results.length) return res.results.slice(0, 8);
  }
  return [];
}

export function startPipeline(id: string) {
  if (running.has(id)) return;
  const ctrl = new AbortController();
  running.set(id, ctrl);
  runPipeline(id, ctrl.signal)
    .catch(async (e) => {
      if (ctrl.signal.aborted || e instanceof ProjectGoneError || e instanceof AbortError) return;
      console.error("[pipeline]", id, e);
      await updateProject(id, (p) => {
        p.status = "error";
        p.error = (e as Error).message;
      }).catch(() => {});
    })
    .finally(() => {
      if (running.get(id) === ctrl) running.delete(id);
    });
}

/**
 * After a server restart the in-memory pipelines are gone, and projects that were half-way stay
 * frozen in "uploaded"/"transcribing"/"scening"/"stock". Any such project that has no pipeline
 * running in this process is resumed; the pipeline skips what is already done (words, scenes,
 * assets). Checked at most every 20 s, from the project list and project GETs.
 */
const gr = globalThis as unknown as { __mytakeResumeAt?: number };
export async function resumeStalePipelines() {
  const now = Date.now();
  if (gr.__mytakeResumeAt && now - gr.__mytakeResumeAt < 20_000) return;
  gr.__mytakeResumeAt = now;
  const projects = await listProjects().catch(() => []);
  for (const p of projects) {
    if (["uploaded", "transcribing", "scening", "stock"].includes(p.status) && !running.has(p.id)) {
      console.log("[pipeline] resuming", p.id, p.status);
      startPipeline(p.id);
    }
  }
}

/** Stop a running pipeline (kills whisper/claude/codex child processes). */
export function cancelPipeline(id: string) {
  const ctrl = running.get(id);
  if (ctrl) {
    ctrl.abort();
    running.delete(id);
  }
}

async function runPipeline(id: string, signal: AbortSignal) {
  const project = await readProject(id);
  if (!project) throw new ProjectGoneError(id);
  const audioPath = urlToPath(project.audio.src);
  if (!audioPath) throw new Error("audio file missing");

  // 1. Transcribe
  if (project.words.length === 0) {
    // One Whisper at a time: it already uses every core, two at once just slow each other down.
    const { duration, words, silences } = await withSlot(
      "whisper",
      1,
      signal,
      () => setStatus(id, "transcribing", "En cola para transcribir: otro video está usando Whisper…"),
      async () => {
        await setStatus(id, "transcribing", "Transcribiendo el audio con Whisper…");
        const duration = await probeDuration(audioPath);
        const wav = wavPath(projectDir(id));
        try {
          const words = await transcribe(audioPath, projectDir(id), project.language, signal, true);
          // Where the narrator pauses: scene cuts go there (Silero VAD + energy, see lib/silences.ts).
          await setStatus(id, "transcribing", "Detectando los silencios de la narración (Silero VAD)…");
          const { silences } = await detectSilences(wav, duration, signal);
          return { duration, words, silences };
        } finally {
          await fs.rm(wav, { force: true }).catch(() => {});
        }
      },
    );
    if (words.length === 0) throw new Error("Whisper no encontró voz en el audio.");
    // The author's text, if given: its words (names, numbers, punctuation) with Whisper's timings.
    let finalWords = words;
    let scriptAlign: Project["scriptAlign"];
    if (project.script?.trim()) {
      await setStatus(id, "transcribing", "Alineando la transcripción con tu texto de narración…");
      const r = alignScript(words, project.script);
      scriptAlign = { matched: r.matched, total: r.total, applied: r.applied };
      if (r.applied) finalWords = r.words;
    }
    // Words never cover a pause: subtitles and cuts follow the voice.
    finalWords = snapWordsToSilences(finalWords, silences);
    await updateProject(id, (p) => {
      p.words = finalWords;
      p.silences = silences;
      p.audio.duration = duration;
      if (scriptAlign) p.scriptAlign = scriptAlign;
      else delete p.scriptAlign;
    });
  }

  // 2. Scenes
  let p = (await readProject(id))!;
  if (p.scenes.length === 0) {
    await setStatus(id, "scening", "Dividiendo el guion en escenas…");
    const preset = p.preset ?? DEFAULT_PRESET;
    const available = availableSources(stockConfigured());
    const words = p.words;
    const lang = p.language;
    const choice = { engine: p.sceneAI, model: p.aiModel, effort: p.aiEffort };
    const ai = await withSlot(
      "scene-ai",
      SCENE_AI_SLOTS,
      signal,
      p.sceneAI === "none" ? null : () => setStatus(id, "scening", "En cola para la IA: otros videos están dividiendo sus escenas…"),
      async () => {
        if (p.sceneAI !== "none") await setStatus(id, "scening", "Dividiendo el guion en escenas…");
        return splitWithAI(
          words,
          lang,
          choice,
          preset,
          available,
          (m) => void setStatus(id, "scening", m).catch(() => {}),
          signal,
          !!p.scriptAlign?.applied,
          p.silences ?? [],
        );
      },
    );
    // Without AI, sources are picked by rules in the stock step (heuristicSource).
    const silences = p.silences ?? [];
    const split = ai
      ? scenesFromWordRanges(p.words, p.audio.duration, ai.ranges, silences)
      : fallbackSplit(p.words, p.audio.duration, silences);
    // Channel style: scene i gets transitions[i % n] and motions[i % m].
    const scenes = applyStyleRotation(split, preset.transitions ?? [], preset.motions ?? []);
    const { density, kinds } = preset.highlights ?? DEFAULT_PRESET.highlights;
    const highlights = ai
      ? buildHighlights(ai.highlights, p.words, scenes, density, kinds)
      : heuristicHighlights(p.words, scenes, density, kinds);
    await updateProject(id, (pp) => {
      pp.scenes = scenes;
      pp.highlights = highlights;
      pp.sceneAIUsed = ai?.engine ?? "reglas (sin IA)";
    });
  }

  // 3. Stock: every scene uses the source the AI chose for it (rules without AI). Rate-limited.
  const cfg = stockConfigured();
  const available = availableSources(cfg);
  await updateProject(id, (pp) => {
    pp.scenes = pp.scenes.map((s, i) => {
      if (s.asset) return s;
      let { source, query, sourceReason } = s;
      if (source) {
        // A key may have been removed since the AI chose: remap to an available source.
        source = resolveSource(source.provider, source.type, available);
      } else {
        const h = heuristicSource(s, pp.highlights ?? [], available, i);
        source = h.step;
        query ??= h.query;
        sourceReason ??= h.reason;
      }
      return { ...s, source, query, sourceReason, mediaType: source.type, pendingGoogle: source.provider === "google" };
    });
  });
  p = (await readProject(id))!;
  const anyStock = available.some((a) => a !== "google");
  const todo = p.scenes.filter((s) => !s.asset && (s.keywords.length || s.query));
  if (todo.length) {
    const queue = [...todo];
    let done = 0;
    let pausedUntil = 0; // shared by workers when the providers are out of quota
    const progress = (extra = "") =>
      updateProject(id, (pp) => {
        pp.status = "stock";
        pp.statusMessage = `Buscando imágenes y videos para cada escena… ${done}/${todo.length}${extra}`;
      });

    const worker = async () => {
      while (queue.length) {
        if (signal.aborted) throw new AbortError();
        if (pausedUntil > Date.now()) await sleep(pausedUntil - Date.now(), signal);
        const scene = queue.shift()!;
        let found: SceneStockResult;
        try {
          found = scene.pendingGoogle
            ? { alternatives: await googleSuggestions(scene, available) }
            : await findStockForScene(id, scene, available, signal);
        } catch (e) {
          if (e instanceof AllProvidersBlocked) {
            queue.unshift(scene); // try this scene again after the pause
            pausedUntil = Math.max(pausedUntil, e.retryAt);
            const at = new Date(e.retryAt).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
            await progress(
              ` · Esperando cupo de las APIs, se reanuda a las ${at} (${e.detail}). Para más cupo, pide el aumento gratuito a Pexels (pexels.com/api) o Pixabay (pixabay.com/api/docs).`,
            );
            continue;
          }
          if (e instanceof ProjectGoneError || e instanceof AbortError) throw e;
          console.warn("[pipeline] stock failed for scene", scene.id, (e as Error).message);
          found = { alternatives: [] };
        }
        done++;
        await updateProject(id, (pp) => {
          const s = pp.scenes.find((x) => x.id === scene.id);
          if (s && !s.asset) {
            s.asset = found.asset;
            s.alternatives = found.alternatives;
            if (found.usedStep) s.mediaType = found.usedStep.type;
          }
        });
        await progress();
      }
    };
    await Promise.all(Array.from({ length: STOCK_WORKERS }, worker));
  }

  const finalProject = (await readProject(id))!;
  const finalScenes = finalProject.scenes;
  const sa = finalProject.scriptAlign;
  const pendingGoogle = finalScenes.filter((s) => s.pendingGoogle && !s.asset).length;
  const missingMedia = finalScenes.filter((s) => !s.asset && !s.pendingGoogle).length;
  const notes = [
    sa
      ? sa.applied
        ? `Subtítulos alineados con tu texto (${sa.matched} de ${sa.total} palabras coinciden).`
        : `Tu texto no coincide con el audio (${Math.round((100 * sa.matched) / Math.max(1, sa.total))} %): se usó la transcripción de Whisper.`
      : "",
    !anyStock ? "No hay ninguna fuente automática disponible: añade recursos a mano o configura .env.local." : "",
    pendingGoogle ? `${pendingGoogle} escena${pendingGoogle === 1 ? " espera" : "s esperan"} una imagen de Google Imágenes.` : "",
    missingMedia && anyStock
      ? `${missingMedia} escena${missingMedia === 1 ? " quedó" : "s quedaron"} sin medio: ninguna fuente encontró resultados.`
      : "",
  ].filter(Boolean);
  await setStatus(id, "ready", notes.join(" ") || undefined);
}

