/**
 * Client-side rate limiting for the stock APIs, kept below the official limits:
 *
 *  - Pexels:  200 requests/hour and 20,000/month (https://www.pexels.com/api/documentation/).
 *             X-Ratelimit-* headers describe only the MONTHLY quota; Reset is a UNIX timestamp.
 *             Headers are absent on 429.
 *  - Pixabay: 100 requests per 60 s per key (https://pixabay.com/api/docs/).
 *             X-RateLimit-Reset is the number of SECONDS until the window resets.
 *
 *  - Openverse (anonymous): 100/min burst and 1,000/day sustained, reported in the
 *             X-RateLimit-{Limit,Available}-anon_{burst,sustained} headers.
 *  - Wikimedia Commons: 200/min for unauthenticated clients with a descriptive User-Agent;
 *             requests should go in series (https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits).
 *  - Brave Search: per plan (paid credits, 1+ req/s); 429 RATE_LIMITED / QUOTA_LIMITED.
 *
 * We use our own lower caps and persist the request log to disk so restarts don't reset the count. No "server-only" import so the limiter can be unit-tested with plain node.
 */
import fs from "node:fs";
import path from "node:path";

import { STOCK_PROVIDERS, type StockProvider } from "./providers";
export { PROVIDER_NAMES, STOCK_PROVIDERS, type StockProvider } from "./providers";

/** monthlyFloor: stop when the provider's long-term quota (month, or day for Openverse) drops below this. */
type Config = { windowMs: number; max: number; minGapMs: number; monthlyFloor?: number };

export const LIMITS: Record<StockProvider, Config> = {
  pexels: { windowMs: 60 * 60 * 1000, max: 180, minGapMs: 250, monthlyFloor: 100 },
  pixabay: { windowMs: 60 * 1000, max: 90, minGapMs: 700 },
  openverse: { windowMs: 60 * 1000, max: 40, minGapMs: 1200, monthlyFloor: 50 },
  wikimedia: { windowMs: 60 * 1000, max: 100, minGapMs: 400 },
  brave: { windowMs: 60 * 60 * 1000, max: 120, minGapMs: 1100, monthlyFloor: 20 },
};

type ProviderState = {
  timestamps: number[];
  lastAt: number;
  cooldownUntil: number;
  // Pexels monthly quota (from headers)
  monthlyLimit?: number;
  monthlyRemaining?: number;
  monthlyResetAt?: number;
  // Pixabay window info (from headers)
  windowRemaining?: number;
  windowResetAt?: number;
};

type State = Record<StockProvider, ProviderState>;

export type AcquireResult = { ok: true } | { ok: false; retryAt: number; reason: string };

export type QuotaSnapshot = Record<
  StockProvider,
  {
    used: number;
    max: number;
    windowMs: number;
    available: boolean;
    retryAt?: number;
    reason?: string;
    monthlyLimit?: number;
    monthlyRemaining?: number;
    monthlyResetAt?: number;
  }
>;

const empty = (): ProviderState => ({ timestamps: [], lastAt: 0, cooldownUntil: 0 });

export function createLimiter(opts: {
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  file?: string | null;
  limits?: Record<StockProvider, Config>;
} = {}) {
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const limits = opts.limits ?? LIMITS;
  const file = opts.file ?? null;

  const fresh = (saved: Partial<State> = {}) =>
    Object.fromEntries(STOCK_PROVIDERS.map((p) => [p, { ...empty(), ...saved[p] }])) as State;
  let state: State = fresh();
  if (file) {
    try {
      state = fresh(JSON.parse(fs.readFileSync(file, "utf8")) as Partial<State>);
    } catch {}
  }

  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const persist = () => {
    if (!file || saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file + ".tmp", JSON.stringify(state));
        fs.renameSync(file + ".tmp", file);
      } catch (e) {
        console.warn("[ratelimit] could not persist", (e as Error).message);
      }
    }, 250);
  };

  const prune = (p: StockProvider, t: number) => {
    const s = state[p];
    const cutoff = t - limits[p].windowMs;
    while (s.timestamps.length && s.timestamps[0] <= cutoff) s.timestamps.shift();
  };

  /** When may the next request go out? Returns null if right now. */
  const blockedUntil = (p: StockProvider, t: number): { at: number; reason: string } | null => {
    const s = state[p];
    const cfg = limits[p];
    prune(p, t);
    if (s.windowResetAt !== undefined && s.windowResetAt <= t) {
      s.windowRemaining = undefined;
      s.windowResetAt = undefined;
    }
    const reasons: { at: number; reason: string }[] = [];
    if (s.cooldownUntil > t) reasons.push({ at: s.cooldownUntil, reason: "respuesta 429 del servidor" });
    if (
      cfg.monthlyFloor !== undefined &&
      s.monthlyRemaining !== undefined &&
      s.monthlyRemaining < cfg.monthlyFloor &&
      (s.monthlyResetAt ?? 0) > t
    ) {
      reasons.push({ at: s.monthlyResetAt!, reason: p === "openverse" ? "cuota diaria casi agotada" : "cuota mensual casi agotada" });
    }
    if (s.windowRemaining !== undefined && s.windowRemaining <= 0 && (s.windowResetAt ?? 0) > t) {
      reasons.push({ at: s.windowResetAt!, reason: "límite por minuto" });
    }
    if (s.timestamps.length >= cfg.max) {
      reasons.push({ at: s.timestamps[0] + cfg.windowMs, reason: `máximo ${cfg.max} por ${cfg.windowMs >= 3600000 ? "hora" : "minuto"}` });
    }
    if (s.lastAt + cfg.minGapMs > t) reasons.push({ at: s.lastAt + cfg.minGapMs, reason: "espaciado" });
    if (!reasons.length) return null;
    return reasons.reduce((a, b) => (b.at > a.at ? b : a));
  };

  // One queue per provider so concurrent callers don't race for the same slot.
  const queues = Object.fromEntries(STOCK_PROVIDERS.map((p) => [p, Promise.resolve()])) as Record<StockProvider, Promise<unknown>>;

  /**
   * Reserve one request slot. Waits up to maxWaitMs for a slot to free up;
   * otherwise returns { ok:false, retryAt } without making the caller wait longer.
   */
  function acquire(p: StockProvider, maxWaitMs = 0): Promise<AcquireResult> {
    const run = async (): Promise<AcquireResult> => {
      const deadline = now() + maxWaitMs;
      for (;;) {
        const t = now();
        const b = blockedUntil(p, t);
        if (!b) {
          state[p].timestamps.push(t);
          state[p].lastAt = t;
          if (state[p].windowRemaining !== undefined) state[p].windowRemaining!--;
          if (state[p].monthlyRemaining !== undefined) state[p].monthlyRemaining!--;
          persist();
          return { ok: true };
        }
        if (b.at > deadline) return { ok: false, retryAt: b.at, reason: b.reason };
        await sleep(Math.max(1, b.at - t));
      }
    };
    const next = queues[p].then(run, run);
    queues[p] = next.catch(() => {});
    return next;
  }

  /** Update quota info from a successful response's headers. */
  function record(p: StockProvider, headers: Headers) {
    const s = state[p];
    const num = (h: string) => {
      const v = headers.get(h);
      return v === null || v === "" || isNaN(+v) ? undefined : +v;
    };
    if (p === "pexels") {
      const limit = num("x-ratelimit-limit");
      const remaining = num("x-ratelimit-remaining");
      const reset = num("x-ratelimit-reset");
      if (limit !== undefined) s.monthlyLimit = limit;
      if (remaining !== undefined) s.monthlyRemaining = remaining;
      if (reset !== undefined) s.monthlyResetAt = reset * 1000;
    } else if (p === "pixabay") {
      const remaining = num("x-ratelimit-remaining");
      const reset = num("x-ratelimit-reset");
      if (remaining !== undefined) s.windowRemaining = remaining;
      if (reset !== undefined) s.windowResetAt = now() + reset * 1000;
    } else if (p === "openverse") {
      // "100/min" style limits; "available" counts down.
      const burst = num("x-ratelimit-available-anon_burst");
      const day = num("x-ratelimit-available-anon_sustained");
      const dayLimit = parseInt(headers.get("x-ratelimit-limit-anon_sustained") ?? "", 10);
      if (burst !== undefined) {
        s.windowRemaining = burst;
        s.windowResetAt = now() + 60_000;
      }
      if (day !== undefined) {
        s.monthlyRemaining = day;
        if (!s.monthlyResetAt || s.monthlyResetAt <= now()) s.monthlyResetAt = now() + 24 * 3600_000;
      }
      if (!isNaN(dayLimit)) s.monthlyLimit = dayLimit;
    } else if (p === "brave") {
      // Brave sends comma lists "per-second, per-month" when it sends them at all.
      const list = (h: string) => (headers.get(h) ?? "").split(",").map((x) => parseInt(x.trim(), 10));
      const [, monthRemaining] = list("x-ratelimit-remaining");
      const [, monthLimit] = list("x-ratelimit-limit");
      const [, monthReset] = list("x-ratelimit-reset");
      if (!isNaN(monthRemaining)) s.monthlyRemaining = monthRemaining;
      if (!isNaN(monthLimit)) s.monthlyLimit = monthLimit;
      if (!isNaN(monthReset)) s.monthlyResetAt = now() + monthReset * 1000;
    }
    persist();
  }

  /** The server said 429: back off. */
  function on429(p: StockProvider, headers?: Headers) {
    const s = state[p];
    const t = now();
    const retryAfter = Number(headers?.get("retry-after"));
    if (p === "pixabay") {
      const reset = Number(headers?.get("x-ratelimit-reset"));
      s.cooldownUntil = t + (isFinite(reset) && reset > 0 ? reset : 60) * 1000;
      s.windowRemaining = 0;
      s.windowResetAt = s.cooldownUntil;
    } else if (p === "pexels") {
      // Pexels sends no headers on 429: wait until the oldest request in the hour leaves the window,
      // and at least one minute.
      prune(p, t);
      const oldest = s.timestamps[0];
      s.cooldownUntil = Math.max(t + 60_000, oldest ? oldest + limits.pexels.windowMs : t + 15 * 60_000);
    } else {
      // Openverse / Wikimedia / Brave: honor Retry-After, else back off one minute.
      s.cooldownUntil = t + (isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 60) * 1000;
    }
    persist();
  }

  function snapshot(): QuotaSnapshot {
    const t = now();
    const one = (p: StockProvider) => {
      const b = blockedUntil(p, t);
      const s = state[p];
      const longBlock = b && b.reason !== "espaciado";
      return {
        used: s.timestamps.length,
        max: limits[p].max,
        windowMs: limits[p].windowMs,
        available: !longBlock,
        retryAt: longBlock ? b!.at : undefined,
        reason: longBlock ? b!.reason : undefined,
        monthlyLimit: s.monthlyLimit,
        monthlyRemaining: s.monthlyRemaining,
        monthlyResetAt: s.monthlyResetAt,
      };
    };
    return Object.fromEntries(STOCK_PROVIDERS.map((p) => [p, one(p)])) as QuotaSnapshot;
  }

  return { acquire, record, on429, snapshot };
}

export type Limiter = ReturnType<typeof createLimiter>;

// One shared limiter per server process (survives Next dev hot reloads via globalThis).
// Bump LIMITER_VERSION when the provider list or the state shape changes so a running dev server
// builds a new one (it reloads the persisted request log, so no counts are lost).
const LIMITER_VERSION = 2;
const g = globalThis as unknown as { __mytakeLimiter?: Limiter; __mytakeLimiterVersion?: number };
export function limiter(): Limiter {
  if (!g.__mytakeLimiter || g.__mytakeLimiterVersion !== LIMITER_VERSION) {
    const dataDir = path.resolve(process.env.MYTAKE_DATA_DIR || path.join(process.cwd(), "data"));
    g.__mytakeLimiter = createLimiter({ file: path.join(dataDir, "ratelimit.json") });
    g.__mytakeLimiterVersion = LIMITER_VERSION;
  }
  return g.__mytakeLimiter;
}
