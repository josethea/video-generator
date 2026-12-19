import { NextResponse } from "next/server";
import { unzip, type Unzipped } from "fflate";
import { readProject } from "@/lib/store";
import { saveUpload } from "@/lib/uploads";
import { newId } from "@/lib/scenes";
import { EXT, sniff } from "@/lib/safe-fetch";
import { entryKey } from "@/lib/google-batch";
import type { Asset } from "@/lib/types";

export const runtime = "nodejs";

const MAX_ZIP = 1024 * 1024 * 1024; // 1 GB
const MAX_ENTRY = 60 * 1024 * 1024; // 60 MB per image
const MAX_TOTAL = 1536 * 1024 * 1024; // 1.5 GB uncompressed

type Skipped = { name: string; reason: string };

/**
 * Import a ZIP of images named after scenes. Form: file (the .zip), targets (JSON {"10": "s_ab12", ...}:
 * the editor's current scene numbers and ids), optional only (JSON list of scene ids the ZIP may fill,
 * e.g. just the scenes with no media: an image for any other scene is skipped, never replacing media). Saves each matching image and returns
 * { assigned: [{ sceneId, asset, file }], skipped: [{ name, reason }] }; the editor assigns them.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await readProject(id))) return NextResponse.json({ error: "not found" }, { status: 404 });
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Falta el archivo ZIP." }, { status: 400 });
  if (file.size > MAX_ZIP) return NextResponse.json({ error: "El ZIP pasa de 1 GB." }, { status: 400 });
  let targets: Record<string, string>;
  try {
    const raw = JSON.parse(String(form.get("targets") || "{}"));
    targets = Object.fromEntries(Object.entries(raw).filter(([k, v]) => typeof v === "string" && /^[\w-]{1,40}$/.test(k)) as [string, string][]);
  } catch {
    return NextResponse.json({ error: "targets inválido" }, { status: 400 });
  }

  let only: Set<string> | null = null;
  if (form.get("only")) {
    try {
      const raw = JSON.parse(String(form.get("only")));
      if (!Array.isArray(raw)) throw new Error();
      only = new Set(raw.filter((x): x is string => typeof x === "string"));
    } catch {
      return NextResponse.json({ error: "only inválido" }, { status: 400 });
    }
  }

  const buf = new Uint8Array(await file.arrayBuffer());
  const skipped: Skipped[] = [];
  const chosen = new Map<string, string>(); // sceneId → entry name (first one wins)
  let total = 0;
  let files: Unzipped;
  try {
    files = await new Promise<Unzipped>((resolve, reject) =>
      unzip(
        buf,
        {
          filter: (f) => {
            const key = entryKey(f.name);
            if (key === null) {
              if (!f.name.endsWith("/") && !f.name.includes("__MACOSX") && !f.name.split("/").pop()!.startsWith(".")) {
                skipped.push({ name: f.name, reason: "el nombre no es un número de escena" });
              }
              return false;
            }
            const sceneId = targets[key];
            if (!sceneId) return skipped.push({ name: f.name, reason: `no existe la escena ${key}` }), false;
            if (only && !only.has(sceneId)) return skipped.push({ name: f.name, reason: `la escena ${key} no es una de las escenas sin medio` }), false;
            if (chosen.has(sceneId)) return skipped.push({ name: f.name, reason: `la escena ${key} ya tiene otra imagen en el ZIP` }), false;
            if (f.originalSize > MAX_ENTRY) return skipped.push({ name: f.name, reason: "pasa de 60 MB" }), false;
            if (total + f.originalSize > MAX_TOTAL) return skipped.push({ name: f.name, reason: "el ZIP descomprimido es demasiado grande" }), false;
            total += f.originalSize;
            chosen.set(sceneId, f.name);
            return true;
          },
        },
        (err, data) => (err ? reject(err) : resolve(data)),
      ),
    );
  } catch {
    return NextResponse.json({ error: "No se pudo leer el ZIP. ¿Está dañado o protegido con contraseña?" }, { status: 400 });
  }

  const assigned: { sceneId: string; asset: Asset; file: string }[] = [];
  for (const [sceneId, name] of chosen) {
    const data = files[name];
    if (!data) continue;
    const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    // Trust the bytes, not the extension: only real JPEG/PNG/WebP/GIF/AVIF images get in.
    const mime = sniff(b);
    const info = mime ? EXT[mime] : undefined;
    if (!info || info.type !== "image") {
      skipped.push({ name, reason: "no es una imagen JPG, PNG, WebP, GIF o AVIF" });
      continue;
    }
    const base = name.split("/").pop()!;
    const saved = await saveUpload(id, "assets", new File([b], `zip${info.ext}`, { type: mime! }));
    assigned.push({
      sceneId,
      file: name,
      asset: { id: newId("up"), provider: "upload", type: "image", src: saved.url, thumb: saved.url, credit: base, origin: "google" },
    });
  }
  return NextResponse.json({ assigned, skipped });
}
