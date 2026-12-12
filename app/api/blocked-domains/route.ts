import { NextResponse } from "next/server";
import { DEFAULT_BLOCKED_DOMAINS } from "@/lib/blocked-domains";
import { readBlockedConfig, saveBlockedConfig, type BlockedConfig } from "@/lib/blocked-domains-store";

export const runtime = "nodejs";

/** Defaults, the user's additions and the defaults they chose to allow. */
export async function GET() {
  return NextResponse.json({ defaults: DEFAULT_BLOCKED_DOMAINS, ...(await readBlockedConfig()) });
}

export async function PUT(req: Request) {
  const body = (await req.json().catch(() => null)) as Partial<BlockedConfig> | null;
  if (!body) return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  const saved = await saveBlockedConfig({ extra: body.extra ?? [], allowed: body.allowed ?? [] });
  return NextResponse.json({ defaults: DEFAULT_BLOCKED_DOMAINS, ...saved });
}
