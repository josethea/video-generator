"use client";

import { SOURCE_PROVIDER_NAMES, type SourceProvider } from "@/lib/types";

const ROLE: Record<SourceProvider, string> = {
  google: "personajes y hechos concretos (manual: pegas la imagen)",
  wikimedia: "lugares, mapas, documentos, archivo histórico",
  openverse: "fotos con licencia libre de temas concretos",
  pexels: "videos e imágenes de recurso",
  pixabay: "videos e imágenes de recurso",
  brave: "búsqueda web de temas concretos",
};
const KEY: Partial<Record<SourceProvider, string>> = { pexels: "PEXELS_API_KEY", pixabay: "PIXABAY_API_KEY", brave: "BRAVE_API_KEY" };
const ORDER: SourceProvider[] = ["google", "wikimedia", "openverse", "pexels", "pixabay", "brave"];

/**
 * Read-only: the sources the AI can choose from for each scene. `keys` comes from /api/health
 * (null while loading); sources without their API key are shown greyed out.
 */
export function AvailableSources({ keys }: { keys: Partial<Record<SourceProvider, boolean>> | null }) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-white/50">
        La IA elige la fuente de cada escena según lo que dice la narración: un personaje o un hecho histórico va a Google
        Imágenes (lo eliges tú en el editor), un lugar a Wikimedia, un ambiente genérico a Pexels o Pixabay…
      </p>
      <ul className="grid sm:grid-cols-2 gap-1.5">
        {ORDER.map((p) => {
          const off = keys ? keys[p] === false : false;
          return (
            <li
              key={p}
              className={`rounded-md border px-2.5 py-1.5 text-xs min-w-0 ${off ? "border-white/5 text-white/30" : "border-white/10"}`}
              title={off ? `Falta ${KEY[p]} en .env.local` : undefined}
            >
              <span className={off ? "" : "text-white/90 font-medium"}>{SOURCE_PROVIDER_NAMES[p]}</span>
              <span className="text-white/40"> · {off ? `sin ${KEY[p]}` : ROLE[p]}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
