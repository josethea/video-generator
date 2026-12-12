"use client";

import { useEffect, useState } from "react";
import { BrandPanel } from "@/components/editor/BrandPanel";
import { BlockedDomainsPanel } from "@/components/settings/BlockedDomainsPanel";
import type { Brand } from "@/lib/types";

export default function BrandPage() {
  const [brand, setBrand] = useState<Brand | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/brand")
      .then((r) => r.json())
      .then(setBrand);
  }, []);

  const save = async () => {
    await fetch("/api/brand", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(brand) });
    setSaved(true);
  };

  if (!brand) return <main className="p-10 text-white/40">Cargando…</main>;
  return (
    <main className="max-w-md mx-auto p-6">
      <h1 className="text-2xl font-semibold mb-1">Identidad visual del canal</h1>
      <p className="text-white/50 text-sm mb-6">Se aplica por defecto a cada video nuevo. Luego puedes cambiarla en cada proyecto.</p>
      <div className="panel p-5">
        <BrandPanel
          standalone
          value={brand}
          onChange={(b) => {
            setBrand(b);
            setSaved(false);
          }}
        />
        <button className="btn-primary w-full mt-5" onClick={save}>
          {saved ? "Guardado ✓" : "Guardar"}
        </button>
      </div>

      <h2 className="text-lg font-semibold mt-10 mb-1">Dominios bloqueados</h2>
      <p className="text-white/50 text-sm mb-4">Para evitar imágenes con derechos de autor en la búsqueda web.</p>
      <div className="panel p-5">
        <BlockedDomainsPanel />
      </div>
    </main>
  );
}
