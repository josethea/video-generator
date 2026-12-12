import { NextResponse } from "next/server";
import { readBrandPreset, saveBrandPreset } from "@/lib/store";
import type { Brand } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(await readBrandPreset());
}

/** Save the channel identity used as default for new projects. */
export async function PUT(req: Request) {
  const b = (await req.json()) as Brand;
  await saveBrandPreset({ ...(await readBrandPreset()), ...b });
  return NextResponse.json({ ok: true });
}
