// Renders one project to MP4 with Remotion. Spawned by /api/projects/[id]/render.
// Usage: node scripts/render.mjs <projectId> <baseUrl>
// Progress is written to data/projects/<id>/render.json.
import fs from "node:fs/promises";
import path from "node:path";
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

function absolutize(value) {
  if (typeof value === "string") return value.startsWith("/api/files/") ? baseUrl + value : value;
  if (Array.isArray(value)) return value.map(absolutize);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, absolutize(v)]));
  }
  return value;
}

try {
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

  const composition = await selectComposition({ serveUrl, id: "MyTake", inputProps });
  // Render outside the project folder so a delete mid-render can't be undone by the renderer.
  const tmpDir = path.join(dataDir, ".renders");
  await fs.mkdir(tmpDir, { recursive: true });
  const tmpOut = path.join(tmpDir, `${projectId}.mp4`);
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    crf: 20,
    audioCodec: "aac",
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
