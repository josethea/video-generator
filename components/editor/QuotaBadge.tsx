"use client";

import { useEffect, useState } from "react";
import type { QuotaSnapshot } from "@/lib/ratelimit";
import { PROVIDER_NAMES, STOCK_PROVIDERS, type StockProvider } from "@/lib/providers";

type QuotaResponse = { configured: Record<StockProvider, boolean>; quota: QuotaSnapshot };

const time = (t: number) => new Date(t).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

/** Live view of how much of each stock API we've used (refreshes every few seconds and after searches). */
export function QuotaBadge({ refreshKey }: { refreshKey: number }) {
  const [q, setQ] = useState<QuotaResponse | null>(null);

  useEffect(() => {
    let stop = false;
    const load = () =>
      fetch("/api/stock/quota", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => !stop && setQ(d))
        .catch(() => {});
    load();
    const t = setInterval(load, 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [refreshKey]);

  if (!q) return null;
  const per = (ms: number) => (ms >= 3600000 ? "esta hora" : "por minuto");
  const longLabel = (p: StockProvider) => (p === "openverse" ? "hoy" : "este mes");
  // Keyless web providers only show up once they've been used, to keep the badge short.
  const rows = STOCK_PROVIDERS.filter((p) => q.configured[p] && (p === "pexels" || p === "pixabay" || q.quota[p]?.used > 0)).map((p) => {
    const s = q.quota[p];
    return {
      name: PROVIDER_NAMES[p],
      ok: s.available,
      text: s.available
        ? `${s.used}/${s.max} ${per(s.windowMs)}${s.monthlyRemaining !== undefined ? ` · quedan ${s.monthlyRemaining.toLocaleString("es")} ${longLabel(p)}` : ""}`
        : `sin cupo hasta las ${time(s.retryAt!)} (${s.reason})`,
    };
  });
  return (
    <div className="text-[11px] text-white/45 space-y-0.5 mt-1.5">
      {rows.map((r) => (
          <div key={r.name} className={r.ok ? "" : "text-amber-300"}>
            {r.name}: {r.text}
          </div>
        ))}
      <div>
        Resultados en caché 24 h: repetir una búsqueda no gasta cupo. Imágenes y videos de{" "}
        <a href="https://www.pexels.com" target="_blank" rel="noreferrer" className="underline hover:text-white">
          Pexels
        </a>{" "}
        y{" "}
        <a href="https://pixabay.com" target="_blank" rel="noreferrer" className="underline hover:text-white">
          Pixabay
        </a>
        .
      </div>
    </div>
  );
}
