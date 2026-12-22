// Renders one project to MP4 with Remotion. Spawned by /api/projects/[id]/render.
// Usage: node scripts/render.mjs <projectId> <baseUrl>
// Progress is written to data/projects/<id>/render.json.
import fs from "node:fs/promises";
import { unlinkSync, readFileSync, createReadStream } from "node:fs";
import http from "node:http";
import path from "node:path";
import os from "node:os";
import { bundle } from "@remotion/bundler";
import { openBrowser, renderMedia, selectComposition } from "@remotion/renderer";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";

const [, , projectId, baseUrl] = process.argv;
if (!projectId || !baseUrl) {
  console.error("usage: render.mjs <projectId> <baseUrl>");
  process.exit(2);
}
const root = process.cwd();
const dataDir = path.resolve(process.env.MYTAKE_DATA_DIR || path.join(root, "data"));
const dir = path.join(dataDir, "projects", projectId);
const stateFile = path.join(dir, "render.json");

const projectExists = () =>
  fs.access(path.join(dir, "project.json")).then(
    () => true,
    () => false,
  );

let last = 0;
/** Write progress. If the project was deleted, stop quietly and never recreate its folder. */
async function state(s, force = false) {
  const now = Date.now();
  if (!force && now - last < 700) return;
  last = now;
  try {
    const tmp = stateFile + ".tmp";
    await fs.writeFile(tmp, JSON.stringify({ ...s, updatedAt: new Date().toISOString(), pid: process.pid }));
    await fs.rename(tmp, stateFile);
  } catch (e) {
    if (e?.code === "ENOENT") {
      console.error(`[render] project ${projectId} was deleted, stopping.`);
      process.exit(0);
    }
    throw e;
  }
}

// ---- Media server ------------------------------------------------------------------------------
// Chrome and Remotion's frame extractor fetch every clip, image and audio file of the video. They
// used to come from the Next dev server, which also serves the editor, the home page polling and
// the autosaves: a download that stalled there for 2 minutes failed the whole render with a
// delayRender() timeout. This process serves /api/files/<project>/<path> itself, straight from disk.
const TYPES = {
  ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".m4v": "video/mp4",
  ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".aac": "audio/aac", ".ogg": "audio/ogg", ".flac": "audio/flac",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif",
  ".avif": "image/avif", ".svg": "image/svg+xml",
};
const projectsDir = path.join(dataDir, "projects");

async function handleMedia(req, res) {
  const cors = { "Access-Control-Allow-Origin": "*", "Accept-Ranges": "bytes" };
  const m = /^\/api\/files\/([^/]+)\/(.+)$/.exec(new URL(req.url, "http://x").pathname);
  if (!m) return res.writeHead(404, cors).end();
  const base = path.join(projectsDir, decodeURIComponent(m[1]));
  const file = path.resolve(base, ...m[2].split("/").map(decodeURIComponent));
  if (!base.startsWith(projectsDir + path.sep) || !file.startsWith(base + path.sep) || path.basename(file) === "project.json") {
    return res.writeHead(403, cors).end();
  }
  let size;
  try {
    const st = await fs.stat(file);
    if (!st.isFile()) throw new Error();
    size = st.size;
  } catch {
    return res.writeHead(404, cors).end();
  }
  const headers = { ...cors, "Content-Type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream" };
  const r = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? "");
  let start = 0;
  let end = size - 1;
  let status = 200;
  if (r && (r[1] || r[2])) {
    start = r[1] ? parseInt(r[1], 10) : Math.max(0, size - parseInt(r[2], 10));
    end = r[1] && r[2] ? Math.min(parseInt(r[2], 10), size - 1) : size - 1;
    if (start > end) return res.writeHead(416, { ...cors, "Content-Range": `bytes */${size}` }).end();
    status = 206;
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  }
  headers["Content-Length"] = String(end - start + 1);
  res.writeHead(status, headers);
  if (req.method === "HEAD" || size === 0) return res.end();
  createReadStream(file, { start, end }).on("error", () => res.destroy()).pipe(res);
}

function startMediaServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      handleMedia(req, res).catch(() => res.headersSent ? res.destroy() : res.writeHead(500).end());
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.unref();
      resolve(`http://127.0.0.1:${server.address().port}`);
    });
  });
}

// ---- One render at a time -------------------------------------------------------------------
// Remotion already uses every core, and all renders share the bundle folder, so renders take turns
// through a lock file holding the owner's pid. Waiting renders show "queued". A lock whose process
// died (crash, reboot) is taken over.
const lockFile = path.join(dataDir, ".render-lock");
let ownsLock = false;

function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e?.code === "EPERM";
  }
}

async function acquireRenderLock() {
  for (;;) {
    try {
      await fs.writeFile(lockFile, JSON.stringify({ pid: process.pid, projectId }), { flag: "wx" });
      ownsLock = true;
      return;
    } catch (e) {
      if (e?.code !== "EEXIST") throw e;
    }
    let holder = null;
    try {
      holder = JSON.parse(await fs.readFile(lockFile, "utf8"));
    } catch {
      // Half-written or just removed: try again right away.
    }
    if (holder && !pidAlive(holder.pid)) {
      await fs.rm(lockFile, { force: true });
      continue;
    }
    if (!(await projectExists())) process.exit(0); // deleted while waiting
    await state({ status: "queued", progress: 0 }, true);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

function releaseRenderLock() {
  if (!ownsLock) return;
  ownsLock = false;
  try {
    const holder = JSON.parse(readFileSync(lockFile, "utf8"));
    if (holder.pid === process.pid) unlinkSync(lockFile);
  } catch {
    // already gone
  }
}
process.on("exit", releaseRenderLock);
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => process.exit(1));

function absolutize(value, origin) {
  if (typeof value === "string") return value.startsWith("/api/files/") ? origin + value : value;
  if (Array.isArray(value)) return value.map((v) => absolutize(v, origin));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, absolutize(v, origin)]));
  }
  return value;
}

/** Filled once parts are on disk: the error message says the next render goes on from there. */
let resumeNote = "";
/** { done, total } parts on disk, written to render.json on failure for the "Reanudar" button. */
let partsInfo = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RETRY_WAITS = [5, 15, 30, 60]; // seconds before attempts 2, 3, 4, 5

/** Short Spanish label of a failure for the status bar. */
function failureKind(e) {
  const m = String(e?.message ?? e);
  if (isTimeout(e)) return "un fotograma tardó demasiado";
  if (/ERR_NETWORK_CHANGED|ERR_CONNECTION|ERR_INTERNET|Failed to fetch|Request closed|socket hang up|ECONNRESET|ECONNREFUSED/i.test(m)) return "fallo de red";
  if (/got no response|Target closed|Session closed|Protocol error|Navigation|browser/i.test(m)) return "el navegador no respondió";
  return "error";
}

/**
 * Run fn(attempt) up to `attempts` times. Long renders meet transient failures that a new try fixes:
 * Chrome cancels every request in flight when macOS changes a network setting (ERR_NETWORK_CHANGED:
 * Wi-Fi, IPv6 address rotation, VPN, AirDrop — even for localhost), a page that doesn't open, a
 * frame that stalls. Any error is retried after a wait, unless the project was deleted.
 */
async function withRetries(label, fn, { attempts = 5, onRetry } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (e) {
      if (!(await projectExists())) throw e;
      if (attempt >= attempts) throw e;
      const wait = RETRY_WAITS[Math.min(attempt - 1, RETRY_WAITS.length - 1)];
      console.error(`[render] ${label}: attempt ${attempt}/${attempts} failed (${failureKind(e)}), retrying in ${wait} s:`, e?.message ?? e);
      await onRetry?.(e, attempt, wait);
      await sleep(wait * 1000);
      if (!(await projectExists())) process.exit(0);
    }
  }
}

/**
 * Test-only: MYTAKE_RENDER_FAKE_FAIL="1:network,2:nopage" makes the first attempt of those parts
 * (1-based) fail like the real errors; "2:network:all" fails every attempt of part 2.
 */
const FAKE_FAIL = new Map(
  (process.env.MYTAKE_RENDER_FAKE_FAIL || "").split(",").filter(Boolean).map((x) => {
    const [k, kind, all] = x.split(":");
    return [Number(k), { kind, all: all === "all" }];
  }),
);
function fakeFail(part, attempt) {
  const f = FAKE_FAIL.get(part);
  if (!f || (!f.all && attempt > 1)) return;
  throw new Error(f.kind === "nopage" ? 'Visited "http://localhost:3001/index.html" but got no response. (fake)' : "Failed to load resource: net::ERR_NETWORK_CHANGED (fake)");
}

/** A frame that never arrived: worth one more try (a transient stall), unlike a broken project. */
const isTimeout = (e) => /delayRender|timed? ?out|timeout/i.test(String(e?.message ?? e));

const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH || "ffprobe";

function runTool(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err = (err + d).slice(-2000)));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${path.basename(cmd)} failed (${code}): ${err}`))));
  });
}
const ffmpeg = (args) => runTool(FFMPEG, args);

/** Hash of everything that decides the frames: props, composition code and settings. */
async function renderHash(props, settings) {
  const h = createHash("sha1");
  h.update(JSON.stringify(props));
  h.update(JSON.stringify(settings));
  const walk = async (d) => {
    for (const e of (await fs.readdir(d, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) await walk(f);
      else if (/\.(tsx?|css)$/.test(e.name)) h.update(e.name).update(await fs.readFile(f));
    }
  };
  await walk(path.join(root, "remotion"));
  h.update(await fs.readFile(path.join(root, "lib", "types.ts")));
  return h.digest("hex").slice(0, 16);
}

// ---- Heavy clips -------------------------------------------------------------------------------
// Remotion pulls every video frame through its frame extractor. A 2560×1440 clip at ~14 Mbit/s with a
// keyframe every 3 s costs several times a 1080p one per frame, and with one tab per core asking for
// frames at once the extractor fell behind until a frame waited more than 2 minutes: the
// delayRender() timeouts of «5-urano» and «p_uedswlq2» were both on 1440p Pixabay clips. Such clips
// are converted once to ≤ 1920×1080, a keyframe every second, no audio, kept in the project's
// render-cache/ folder and reused by later renders. The originals are never touched.
const MAX_W = 1920;
const MAX_H = 1080;
const MAX_BITRATE = 12_000_000;

async function probeVideo(file) {
  const out = await runTool(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,bit_rate:format=bit_rate", "-of", "json", file]);
  const j = JSON.parse(out);
  const st = j.streams?.[0] ?? {};
  return { width: Number(st.width) || 0, height: Number(st.height) || 0, bitrate: Number(st.bit_rate) || Number(j.format?.bit_rate) || 0 };
}

async function convertClip(src, dest) {
  const vf = `scale=w='min(${MAX_W},iw)':h='min(${MAX_H},ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p`;
  const base = ["-v", "error", "-y", "-i", src, "-an", "-vf", vf, "-g", "30", "-movflags", "+faststart"];
  const tmp = dest + ".tmp.mp4";
  try {
    await ffmpeg([...base, "-c:v", "h264_videotoolbox", "-b:v", "10M", tmp]);
  } catch {
    await ffmpeg([...base, "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", tmp]);
  }
  await fs.rename(tmp, dest);
}

/** Point the scenes' heavy clips to converted copies (made now, or reused from an earlier render). */
async function prepareClips(scenes) {
  const local = (src) => {
    const m = /^\/api\/files\/([^/]+)\/(.+)$/.exec(src ?? "");
    return m && decodeURIComponent(m[1]) === projectId ? m[2].split("/").map(decodeURIComponent).join("/") : null;
  };
  const rels = [...new Set(scenes.filter((s) => s.asset?.type === "video").map((s) => local(s.asset.src)).filter(Boolean))];
  const cacheDir = path.join(dir, "render-cache");
  const swap = new Map();
  const heavy = [];
  let checked = 0;
  for (const rel of rels) {
    if (rel.startsWith("render-cache/")) continue;
    const src = path.join(dir, rel);
    const st = await fs.stat(src).catch(() => null);
    if (!st) continue;
    const name = `${rel.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.[^.]+$/, "")}-${st.size}-${Math.round(st.mtimeMs)}.mp4`;
    const destRel = `render-cache/${name}`;
    if (await fs.access(path.join(dir, destRel)).then(() => true, () => false)) {
      swap.set(rel, destRel);
    } else {
      const info = await probeVideo(src).catch(() => null);
      if (info && (info.width > MAX_W || info.height > MAX_H || info.bitrate > MAX_BITRATE)) heavy.push({ rel, src, destRel });
    }
    if (++checked % 20 === 0) await state({ status: "bundling", progress: 0, detail: "revisando los clips" });
  }
  if (heavy.length) {
    await fs.mkdir(cacheDir, { recursive: true });
    let done = 0;
    const queue = [...heavy];
    const worker = async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        try {
          await convertClip(c.src, path.join(dir, c.destRel));
          swap.set(c.rel, c.destRel);
        } catch (e) {
          if (!(await projectExists())) process.exit(0);
          console.error(`[render] could not convert ${c.rel}, using the original:`, e?.message ?? e);
        }
        done++;
        await state({ status: "bundling", progress: done / heavy.length, detail: `preparando clips pesados ${done}/${heavy.length}` }, true);
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, heavy.length) }, worker));
    console.error(`[render] converted ${heavy.length} heavy clip(s) to 1080p`);
  }
  if (!swap.size) return scenes;
  return scenes.map((s) => {
    const rel = s.asset?.type === "video" ? local(s.asset.src) : null;
    return rel && swap.has(rel) ? { ...s, asset: { ...s.asset, src: `/api/files/${projectId}/${swap.get(rel)}` } } : s;
  });
}

try {
  await acquireRenderLock();
  // Read the project only once it is our turn, so edits made while queued are rendered.
  const project = JSON.parse(await fs.readFile(path.join(dir, "project.json"), "utf8"));
  // Own media server; the app's URL only if it can't start.
  const mediaOrigin = await startMediaServer().catch((e) => {
    console.error("[render] media server failed, using the app server:", e);
    return baseUrl;
  });
  // Heavy clips (above 1080p or very high bitrate) are converted first: see prepareClips.
  const scenes = await prepareClips(project.scenes.map((s) => ({ ...s, alternatives: [] })));
  const relProps = {
    audio: project.audio,
    words: project.words,
    scenes,
    subtitles: project.subtitles,
    brand: project.brand,
    music: project.music,
    highlights: Array.isArray(project.highlights) ? project.highlights : [],
    look: project.look,
  };
  const inputProps = absolutize(relProps, mediaOrigin);

  await state({ status: "bundling", progress: 0 }, true);
  const serveUrl = await withRetries("bundle", () =>
    bundle({
      entryPoint: path.join(root, "remotion", "index.ts"),
      outDir: path.join(dataDir, ".remotion-bundle"),
      onProgress: (p) => state({ status: "bundling", progress: p / 100 }),
    }),
    { attempts: 3 },
  );

  // Speed (measured on a 60 s video, M-series Mac: 66 s → 24 s):
  // - gl "angle": Chrome draws through the GPU (Metal), so blur/filters/transforms stop costing CPU.
  // - concurrency: one tab per core but one (renders run one at a time, see the lock above).
  // - hardwareAcceleration: H.264 encoded by the Mac's media engine (VideoToolbox). It takes a
  //   bitrate instead of CRF; falls back to x264 by itself where unavailable.
  const chromiumOptions = { gl: process.env.MYTAKE_RENDER_GL || "angle" };
  const concurrency = Number(process.env.MYTAKE_RENDER_CONCURRENCY) || Math.max(1, os.cpus().length - 1);
  const videoBitrate = process.env.MYTAKE_RENDER_BITRATE || "8M";
  const composition = await withRetries("selectComposition", () => selectComposition({ serveUrl, id: "MyTake", inputProps, chromiumOptions }), {
    attempts: 3,
  });
  // Render outside the project folder so a delete mid-render can't be undone by the renderer.
  const tmpDir = path.join(dataDir, ".renders");
  await fs.mkdir(tmpDir, { recursive: true });
  const tmpOut = path.join(tmpDir, `${projectId}.mp4`);

  // ---- Render in parts ------------------------------------------------------------------------
  // A long video is rendered as parts of SEG_FRAMES frames (video only) plus the whole soundtrack
  // once, then joined without re-encoding. A frame that times out repeats only its part (with fewer
  // tabs each time), and the parts already done stay on disk: rendering the same project again
  // (after an error, a crash or a cancel) goes on from where it stopped. Any change to the project,
  // the composition code or the settings starts over (the parts folder is keyed by a hash of them).
  const total = composition.durationInFrames;
  const SEG_FRAMES = Number(process.env.MYTAKE_RENDER_SEGMENT_FRAMES) || 3 * 60 * composition.fps;
  const segCount = Math.max(1, Math.ceil(total / SEG_FRAMES));
  const hash = await renderHash(relProps, { videoBitrate, SEG_FRAMES, w: composition.width, h: composition.height });
  const partsDir = path.join(tmpDir, projectId);
  const manifestFile = path.join(partsDir, "manifest.json");
  let manifest = await fs.readFile(manifestFile, "utf8").then(JSON.parse, () => null);
  if (manifest?.hash !== hash) {
    await fs.rm(partsDir, { recursive: true, force: true });
    await fs.mkdir(partsDir, { recursive: true });
    manifest = { hash, done: [], audio: false };
    await fs.writeFile(manifestFile, JSON.stringify(manifest));
  }
  const saveManifest = () => fs.writeFile(manifestFile, JSON.stringify(manifest));
  const segFile = (k) => path.join(partsDir, `part-${String(k).padStart(3, "0")}.mp4`);
  const audioFile = path.join(partsDir, "audio.wav");

  // Overall progress: the video parts weigh 95 %, the soundtrack 4 %, the join the rest.
  const framesDone = () => manifest.done.reduce((n, k) => n + Math.min(SEG_FRAMES, total - k * SEG_FRAMES), 0);
  const report = (segProgress = 0, segFrames = 0, detail) =>
    state({ status: "rendering", progress: (0.95 * (framesDone() + segProgress * segFrames)) / total + (manifest.audio ? 0.04 : 0), ...(detail ? { detail } : {}) });

  // A new browser for every part and every attempt: Remotion starts a new local server for each
  // renderMedia, and a browser kept from the previous one can hold dead connections to it
  // ("Visited http://localhost:3001/index.html but got no response").
  const withBrowser = async (fn) => {
    const browser = await openBrowser("chrome", { chromiumOptions });
    try {
      return await fn(browser);
    } finally {
      await browser.close({ silent: true }).catch(() => {});
    }
  };

  partsInfo = { done: manifest.done.length, total: segCount };
  const common = { composition, serveUrl, inputProps, chromiumOptions, timeoutInMilliseconds: 120000 };
  if (manifest.done.length) console.error(`[render] resuming: ${manifest.done.length} of ${segCount} parts already rendered`);
  for (let k = 0; k < segCount; k++) {
    if (manifest.done.includes(k)) continue;
    const from = k * SEG_FRAMES;
    const to = Math.min(total, from + SEG_FRAMES) - 1;
    const detail = segCount > 1 ? `parte ${k + 1} de ${segCount}` : "video";
    let tabs = concurrency;
    await withRetries(
      `part ${k + 1}/${segCount}`,
      (attempt) =>
        withBrowser(async (browser) => {
          fakeFail(k + 1, attempt);
          await renderMedia({
            ...common,
            puppeteerInstance: browser,
            codec: "h264",
            hardwareAcceleration: "if-possible",
            videoBitrate,
            muted: true,
            frameRange: [from, to],
            concurrency: tabs,
            outputLocation: segFile(k) + ".tmp.mp4",
            onProgress: ({ progress }) => report(progress, to - from + 1, detail),
          });
        }),
      {
        onRetry: async (e, attempt, wait) => {
          // A stalled frame: fewer tabs, less pressure on the frame extractor. Network: same tabs.
          if (isTimeout(e)) tabs = Math.max(1, Math.floor(tabs / 2));
          await state(
            { status: "rendering", progress: (0.95 * framesDone()) / total, detail: `${detail}: ${failureKind(e)}, reintentando en ${wait} s (${attempt + 1}/5)` },
            true,
          );
        },
      },
    );
    await fs.rename(segFile(k) + ".tmp.mp4", segFile(k));
    manifest.done.push(k);
    await saveManifest();
    partsInfo = { done: manifest.done.length, total: segCount };
    resumeNote = ` · Las partes ya hechas (${manifest.done.length} de ${segCount}) se guardaron: pulsa «Reanudar render» y seguirá desde ahí.`;
  }

  // The soundtrack in one piece (narration, music, fades): sample-exact, no seams between parts.
  // Videos are not decoded for an audio-only render.
  if (!manifest.audio) {
    await state({ status: "rendering", progress: 0.95, detail: "audio" }, true);
    await withRetries(
      "audio",
      () => withBrowser((browser) => renderMedia({ ...common, puppeteerInstance: browser, codec: "wav", outputLocation: audioFile + ".tmp.wav", concurrency })),
      {
        attempts: 3,
        onRetry: (e, attempt, wait) =>
          state({ status: "rendering", progress: 0.95, detail: `audio: ${failureKind(e)}, reintentando en ${wait} s (${attempt + 1}/3)` }, true),
      },
    );
    await fs.rename(audioFile + ".tmp.wav", audioFile);
    manifest.audio = true;
    await saveManifest();
  }

  await state({ status: "rendering", progress: 0.99, detail: "uniendo las partes" }, true);
  const list = path.join(partsDir, "list.txt");
  await fs.writeFile(list, Array.from({ length: segCount }, (_, k) => `file '${segFile(k).replace(/'/g, "'\\''")}'`).join("\n"));
  await ffmpeg([
    "-v", "error", "-y",
    "-f", "concat", "-safe", "0", "-i", list,
    "-i", audioFile,
    "-map", "0:v:0", "-map", "1:a:0",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "320k",
    "-t", String(total / composition.fps),
    "-movflags", "+faststart",
    tmpOut,
  ]);
  if (!(await projectExists())) {
    await fs.rm(tmpOut, { force: true });
    process.exit(0);
  }
  await fs.rename(tmpOut, path.join(dir, "render.mp4"));
  await fs.rm(partsDir, { recursive: true, force: true });
  await state({ status: "done", progress: 1, output: `/api/files/${projectId}/render.mp4` }, true);
  process.exit(0);
} catch (e) {
  await fs.rm(path.join(dataDir, ".renders", `${projectId}.mp4`), { force: true }).catch(() => {});
  if (!(await projectExists())) process.exit(0);
  console.error(e);
  await state(
    {
      status: "error",
      progress: 0,
      error: String(e?.message ?? e).slice(0, 1000) + resumeNote,
      ...(partsInfo?.done ? { partsDone: partsInfo.done, partsTotal: partsInfo.total } : {}),
    },
    true,
  );
  process.exit(1);
}
