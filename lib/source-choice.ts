// Which source covers each scene. Pure module: the AI prompt, the pipeline and tests use it.
import type { StockProvider } from "./providers";
import { IMAGE_ONLY_PROVIDERS, type AssetType, type Highlight, type Scene, type SourceProvider, type SourceStep } from "./types";

/** Sources the AI may choose from, given which providers are configured. Google is always there (manual). */
export function availableSources(cfg: Record<StockProvider, boolean>): SourceProvider[] {
  const out: SourceProvider[] = [];
  for (const p of ["pexels", "pixabay", "openverse", "wikimedia", "brave"] as const) if (cfg[p]) out.push(p);
  out.push("google");
  return out;
}

/** Substitutes for a source that is not available, best first. */
const SUBSTITUTES: Record<SourceProvider, SourceProvider[]> = {
  google: [],
  pexels: ["pixabay", "openverse", "wikimedia"],
  pixabay: ["pexels", "openverse", "wikimedia"],
  openverse: ["wikimedia", "pexels", "pixabay"],
  wikimedia: ["openverse", "brave", "pexels", "pixabay"],
  brave: ["wikimedia", "openverse", "pexels", "pixabay"],
};

const fixType = (provider: SourceProvider, type: AssetType): SourceStep => ({
  provider,
  type: IMAGE_ONLY_PROVIDERS.includes(provider) ? "image" : type,
});

/**
 * Normalize the AI's pick: an unknown or unavailable provider becomes its best available substitute;
 * image-only providers are forced to image. Google always stays (it needs no API).
 */
export function resolveSource(provider: unknown, type: AssetType, available: SourceProvider[]): SourceStep {
  const p = typeof provider === "string" && provider in SUBSTITUTES ? (provider as SourceProvider) : null;
  if (p && available.includes(p)) return fixType(p, type);
  for (const s of p ? SUBSTITUTES[p] : ["pexels", "pixabay", "openverse", "wikimedia"]) {
    if (available.includes(s as SourceProvider)) return fixType(s as SourceProvider, type);
  }
  return { provider: "google", type: "image" };
}

export type StockStep = { provider: StockProvider; type: AssetType };

/** What to try, in order, for a scene: its chosen source, then sensible backups among the available ones. */
export function fallbackChain(step: SourceStep, available: SourceProvider[]): StockStep[] {
  const chains: Record<StockProvider, StockStep[]> = {
    pexels: [
      { provider: "pexels", type: step.type },
      { provider: "pixabay", type: step.type },
      { provider: "pexels", type: step.type === "video" ? "image" : "video" },
    ],
    pixabay: [
      { provider: "pixabay", type: step.type },
      { provider: "pexels", type: step.type },
      { provider: "pixabay", type: step.type === "video" ? "image" : "video" },
    ],
    // Specific sources: when the proper-name search finds nothing, generic stock with the English
    // keywords is the surest backup, then the other specific archives.
    openverse: [
      { provider: "openverse", type: "image" },
      { provider: "pexels", type: "image" },
      { provider: "wikimedia", type: "image" },
      { provider: "pixabay", type: "image" },
    ],
    wikimedia: [
      { provider: "wikimedia", type: "image" },
      { provider: "pexels", type: "image" },
      { provider: "openverse", type: "image" },
      { provider: "brave", type: "image" },
      { provider: "pixabay", type: "image" },
    ],
    brave: [
      { provider: "brave", type: "image" },
      { provider: "wikimedia", type: "image" },
      { provider: "pexels", type: "image" },
      { provider: "openverse", type: "image" },
    ],
  };
  if (step.provider === "google") return [];
  return chains[step.provider].filter((s) => available.includes(s.provider));
}

/**
 * Without AI: named people and quote authors → Google (manual); named places → Wikimedia;
 * anything else → generic stock video, alternating Pexels and Pixabay for variety.
 * Searches must be English and nothing can be translated here, so queries are built only from
 * proper names (valid in any language) plus a year; dates without a name stay generic.
 */
export function heuristicSource(
  scene: Pick<Scene, "id" | "mediaType">,
  highlights: Highlight[],
  available: SourceProvider[],
  index: number,
): { step: SourceStep; query?: string; reason: string } {
  const hs = highlights.filter((h) => h.sceneId === scene.id);
  const person = hs.find((h) => h.kind === "profile" || (h.kind === "quote" && h.secondaryText));
  if (person) {
    const who = person.kind === "quote" ? person.secondaryText! : person.text;
    const year = hs.map((h) => `${h.tag ?? ""} ${h.text}`.match(/\b(1[0-9]{3}|20[0-9]{2})\b/)?.[1]).find(Boolean);
    return { step: { provider: "google", type: "image" }, query: [who, year].filter(Boolean).join(" "), reason: `Personaje: ${who}` };
  }
  const place = hs.find((h) => h.kind === "place");
  if (place) {
    return { step: resolveSource("wikimedia", "image", available), query: place.text, reason: `Lugar: ${place.text}` };
  }
  const stock: SourceProvider = index % 2 === 0 ? "pexels" : "pixabay";
  return { step: resolveSource(stock, scene.mediaType, available), reason: "Imagen de recurso genérica" };
}

/** The query, then shorter versions of it (archives match long phrases poorly): "a b c d e" → "a b c". */
export function queryVariants(query: string | undefined): string[] {
  const q = (query ?? "").trim().replace(/\s+/g, " ");
  if (!q) return [];
  const words = q.split(" ");
  const out = [q];
  if (words.length > 3) out.push(words.slice(0, 3).join(" "));
  if (words.length > 2) out.push(words.slice(0, 2).join(" "));
  return out;
}
