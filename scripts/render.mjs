// Renders one project to MP4 with Remotion. Spawned by /api/projects/[id]/render.
// Usage: node scripts/render.mjs <projectId> <baseUrl>
// Progress is written to data/projects/<id>/render.json.
import fs from "node:fs/promises";
import { unlinkSync, readFileSync } from "node:fs";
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

function absolutize(value) {
  if (typeof value === "string") return value.startsWith("/api/files/") ? baseUrl + value : value;
  if (Array.isArray(value)) return value.map(absolutize);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, absolutize(v)]));
  }
  return value;
}

try {
  await acquireRenderLock();
  // Read the project only once it is our turn, so edits made while queued are rendered.
  const project = JSON.parse(await fs.readFile(path.join(dir, "project.json"), "utf8"));
  const inputProps = absolutize({
    audio: project.audio,
    words: project.words,
    scenes: project.scenes.map((s) => ({ ...s, alternatives: [] })),
    subtitles: project.subtitles,
    brand: project.brand,
    music: project.music,
    highlights: Array.isArray(project.highlights) ? project.highlights : [],
    look: project.look,
  });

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
  await renderMedia({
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
