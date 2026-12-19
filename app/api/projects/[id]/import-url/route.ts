import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { assertProjectExists, fileUrl } from "@/lib/store";
import { ensureProjectSubdir } from "@/lib/uploads";
import { newId } from "@/lib/scenes";
import type { Asset } from "@/lib/types";
import { EXT, MAX_BYTES, fetchMedia, sniff } from "@/lib/safe-fetch";
import { blockedDomains } from "@/lib/blocked-domains-store";
import { isBlockedUrl } from "@/lib/blocked-domains";
import { probeDuration } from "@/lib/whisper";

export const runtime = "nodejs";

/** Google Images links (imgres?imgurl=…) point to the real image in a query param. */
function unwrapGoogle(raw: string): { url: string; pageUrl?: string } {
  try {
    const u = new URL(raw);
    if (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.searchParams.get("imgurl")) {
      return { url: u.searchParams.get("imgurl")!, pageUrl: u.searchParams.get("imgrefurl") ?? undefined };
    }
  } catch {}
  return { url: raw };
}

/** Import an image/video from a URL (e.g. found on Google Images) into the project. Body: { url }. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { url?: string };
  const raw = (body.url || "").trim();
  if (!raw) return NextResponse.json({ error: "Pega la URL de una imagen." }, { status: 400 });

  try {
    await assertProjectExists(id);
    let buf: Buffer;
    let mime: string;
    let source: string;
    let pageUrl: string | undefined;

    const data = raw.match(/^data:(image\/[a-z+]+);base64,(.+)$/i);
    if (data) {
      buf = Buffer.from(data[2], "base64");
      if (buf.length > MAX_BYTES) throw new Error("El archivo pesa más de 40 MB.");
      mime = sniff(buf) ?? data[1].toLowerCase();
      source = "imagen pegada";
    } else {
      const g = unwrapGoogle(raw);
      pageUrl = g.pageUrl;
      const blocked = await blockedDomains();
      const hit = isBlockedUrl(g.pageUrl, blocked);
      if (hit) throw new Error(`Imagen de ${hit}: es un banco de imágenes con derechos y está en tu lista de dominios bloqueados.`);
      const res = await fetchMedia(g.url, blocked);
      buf = res.buf;
      mime = res.mime;
      source = new URL(res.finalUrl).hostname;
      pageUrl ??= res.finalUrl;
    }
    const info = EXT[mime];
    if (!info) throw new Error(`Tipo de archivo no soportado (${mime}).`);

    await assertProjectExists(id);
    const dir = await ensureProjectSubdir(id, "assets");
    const name = `web_${newId("w")}${info.ext}`;
    await fs.writeFile(path.join(dir, name), buf);
    const src = fileUrl(id, `assets/${name}`);
    const asset: Asset = {
      id: newId("web"),
      provider: "web",
      type: info.type,
      src,
      thumb: info.type === "image" ? src : "",
      credit: source,
      pageUrl,
    };
    if (info.type === "video") {
      const duration = await probeDuration(path.join(dir, name)).catch(() => 0);
      if (duration) asset.duration = duration;
    }
    return NextResponse.json({ asset });
  } catch (e) {
    const msg = (e as Error).name === "TimeoutError" ? "El sitio tardó demasiado en responder." : (e as Error).message;
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
