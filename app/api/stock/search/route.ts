import { NextResponse } from "next/server";
import { searchStock, stockConfigured } from "@/lib/stock";
import { PROVIDER_NAMES, STOCK_PROVIDERS, type StockProvider } from "@/lib/providers";

export const runtime = "nodejs";

/**
 * Manual search from the editor. provider: one of STOCK_PROVIDERS, or omitted for Pexels + Pixabay.
 * Openverse / Wikimedia / Brave are image-only.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").trim();
  const provider = url.searchParams.get("provider") as StockProvider | null;
  const imageOnly = provider === "openverse" || provider === "wikimedia" || provider === "brave";
  const type = imageOnly || url.searchParams.get("type") === "image" ? "image" : "video";
  if (!q) return NextResponse.json({ results: [], errors: ["Escribe algo para buscar."] });
  const cfg = stockConfigured();
  const providers: StockProvider[] = provider && STOCK_PROVIDERS.includes(provider) ? [provider] : ["pexels", "pixabay"];
  const missing = providers.filter((p) => !cfg[p]);
  if (missing.length === providers.length) {
    const env = missing.map((p) => `${p.toUpperCase()}_API_KEY`).join(" o ");
    return NextResponse.json({ results: [], errors: [`${missing.map((p) => PROVIDER_NAMES[p]).join(" y ")}: configura ${env} en .env.local`] });
  }
  return NextResponse.json(await searchStock(q, type, 12, providers));
}
