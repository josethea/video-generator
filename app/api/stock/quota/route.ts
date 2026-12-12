import { NextResponse } from "next/server";
import { limiter } from "@/lib/ratelimit";
import { stockConfigured } from "@/lib/stock";

export const runtime = "nodejs";

/** Current use of each stock API against our self-imposed caps. */
export async function GET() {
  return NextResponse.json({ configured: stockConfigured(), quota: limiter().snapshot() });
}
