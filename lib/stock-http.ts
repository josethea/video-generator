import "server-only";
import { limiter, PROVIDER_NAMES, type StockProvider } from "./ratelimit";
import { cacheGet, cacheSet } from "./stock-cache";

/** Which providers can be used. Openverse and Wikimedia need no key. */
export function stockConfigured(): Record<StockProvider, boolean> {
  return {
    pexels: !!process.env.PEXELS_API_KEY,
    pixabay: !!process.env.PIXABAY_API_KEY,
    openverse: true,
    wikimedia: true,
    brave: !!process.env.BRAVE_API_KEY,
  };
}

/** Honest client id, as Wikimedia's API etiquette asks (no browser impersonation). */
export const API_USER_AGENT =
  process.env.MYTAKE_USER_AGENT || "mytake-ai/1.0 (self-hosted video editor; contact via the app's owner)";

/** Thrown when a provider has no quota left within the allowed wait. */
export class QuotaError extends Error {
  constructor(
    public provider: StockProvider,
    public retryAt: number,
    reason: string,
  ) {
    const name = PROVIDER_NAMES[provider];
    const at = new Date(retryAt).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
    super(`${name} sin cupo (${reason}) hasta las ${at}`);
  }
}

export type SearchOpts = { maxWaitMs?: number };

/**
 * Every API call goes: 24 h cache → rate limiter → fetch → record quota headers.
 * On 429 we back off as the provider asks and retry once.
 * `cacheKey` must not contain the API key.
 */
export async function getJson<T>(
  provider: StockProvider,
  cacheKey: string,
  url: string,
  headers: Record<string, string>,
  opts: SearchOpts,
): Promise<T> {
  const cached = await cacheGet<T>(cacheKey);
  if (cached) return cached;
  const lim = limiter();
  for (let attempt = 0; attempt < 2; attempt++) {
    const slot = await lim.acquire(provider, opts.maxWaitMs ?? 5000);
    if (!slot.ok) throw new QuotaError(provider, slot.retryAt, slot.reason);
    const r = await fetch(url, {
      headers: { "User-Agent": API_USER_AGENT, "Accept-Encoding": "gzip", ...headers },
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    if (r.status === 429) {
      lim.on429(provider, r.headers);
      continue;
    }
    if (!r.ok) throw new Error(`${provider} ${r.status}: ${(await r.text()).slice(0, 200)}`);
    lim.record(provider, r.headers);
    const data = (await r.json()) as T;
    await cacheSet(cacheKey, data);
    return data;
  }
  const snap = lim.snapshot()[provider];
  throw new QuotaError(provider, snap.retryAt ?? Date.now() + 60_000, "respuesta 429 del servidor");
}

