import { NextResponse } from "next/server";
import { readProject } from "@/lib/store";
import { downloadAsset } from "@/lib/stock";
import type { Asset } from "@/lib/types";

export const runtime = "nodejs";

const ALLOWED_HOSTS = /(^|\.)(pexels\.com|pixabay\.com|vimeocdn\.com|akamaized\.net)$/;

/** Download a chosen stock result into the project so preview and render use a local copy. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await readProject(id))) return NextResponse.json({ error: "not found" }, { status: 404 });
  const asset = (await req.json()) as Asset;
  const remote = asset.remoteUrl || asset.src;
  // Openverse/Wikimedia/Brave files live on many hosts; downloadAsset fetches those through the
  // SSRF-safe fetcher with the blocked-domains list, so they skip this allow-list.
  const webHosted = asset.provider === "openverse" || asset.provider === "wikimedia" || asset.provider === "brave";
  if (!asset.src.startsWith("/api/files/") && !webHosted) {
    let host = "";
    try {
      host = new URL(remote).hostname;
    } catch {}
    if (!ALLOWED_HOSTS.test(host)) return NextResponse.json({ error: `host not allowed: ${host}` }, { status: 400 });
  }
  try {
    return NextResponse.json({ asset: await downloadAsset(id, asset) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
