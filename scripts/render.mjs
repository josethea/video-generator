// Renders one project to MP4 with Remotion. Spawned by /api/projects/[id]/render.
// Usage: node scripts/render.mjs <projectId> <baseUrl>
// Progress is written to data/projects/<id>/render.json.
import fs from "node:fs/promises";
import { unlinkSync, readFileSync, createReadStream } from "node:fs";
import http from "node:http";
import path from "node:path";
import os from "node:os";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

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

/** A frame that never arrived: worth one more try (a transient stall), unlike a broken project. */
const isTimeout = (e) => /delayRender|timed? ?out|timeout/i.test(String(e?.message ?? e));

try {
  await acquireRenderLock();
  // Read the project only once it is our turn, so edits made while queued are rendered.
  const project = JSON.parse(await fs.readFile(path.join(dir, "project.json"), "utf8"));
  // Own media server; the app's URL only if it can't start.
  const mediaOrigin = await startMediaServer().catch((e) => {
    console.error("[render] media server failed, using the app server:", e);
    return baseUrl;
  });
  const inputProps = absolutize(
    {
      audio: project.audio,
      words: project.words,
      scenes: project.scenes.map((s) => ({ ...s, alternatives: [] })),
      subtitles: project.subtitles,
      brand: project.brand,
      music: project.music,
      highlights: Array.isArray(project.highlights) ? project.highlights : [],
      look: project.look,
    },
    mediaOrigin,
  );

  await state({ status: "bundling", progress: 0 }, true);
  const serveUrl = await bundle({
    entryPoint: path.join(root, "remotion", "index.ts"),
    outDir: path.join(dataDir, ".remotion-bundle"),
    onProgress: (p) => state({ status: "bundling", progress: p / 100 }),
  });

  // Speed (measured on a 60 s video, M-series Mac: 66 s → 24 s):
  // - gl "angle": Chrome draws through the GPU (Metal), so blur/filters/transforms stop costing CPU.
  // - concurrency: one tab per core but one (renders run one at a time, see the lock above).
  // - hardwareAcceleration: H.264 encoded by the Mac's media engine (VideoToolbox). It takes a
  //   bitrate instead of CRF; falls back to x264 by itself where unavailable.
  const chromiumOptions = { gl: process.env.MYTAKE_RENDER_GL || "angle" };
  const concurrency = Number(process.env.MYTAKE_RENDER_CONCURRENCY) || Math.max(1, os.cpus().length - 1);
  const composition = await selectComposition({ serveUrl, id: "MyTake", inputProps, chromiumOptions });
  // Render outside the project folder so a delete mid-render can't be undone by the renderer.
  const tmpDir = path.join(dataDir, ".renders");
  await fs.mkdir(tmpDir, { recursive: true });
  const tmpOut = path.join(tmpDir, `${projectId}.mp4`);
  const render = () => renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    hardwareAcceleration: "if-possible",
    videoBitrate: process.env.MYTAKE_RENDER_BITRATE || "8M",
    audioCodec: "aac",
    chromiumOptions,
    concurrency,
    outputLocation: tmpOut,
    inputProps,
    timeoutInMilliseconds: 120000,
    onProgress: ({ progress }) => state({ status: "rendering", progress }),
  });
  try {
    await render();
  } catch (e) {
    if (!isTimeout(e) || !(await projectExists())) throw e;
    console.error("[render] a frame timed out, retrying once:", e?.message ?? e);
    await state({ status: "rendering", progress: 0 }, true);
    await render();
  }
  if (!(await projectExists())) {
    await fs.rm(tmpOut, { force: true });
    process.exit(0);
  }
  await fs.rename(tmpOut, path.join(dir, "render.mp4"));
  await state({ status: "done", progress: 1, output: `/api/files/${projectId}/render.mp4` }, true);
  process.exit(0);
} catch (e) {
  await fs.rm(path.join(dataDir, ".renders", `${projectId}.mp4`), { force: true }).catch(() => {});
  if (!(await projectExists())) process.exit(0);
  console.error(e);
  await state({ status: "error", progress: 0, error: String(e?.message ?? e).slice(0, 1000) }, true);
  process.exit(1);
}
