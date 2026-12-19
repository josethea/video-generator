import type { Scene } from "./types";

/**
 * Batch flow for the Google Images scenes: export their search terms as JSON, then import a ZIP whose
 * images are named after the scene (e.g. "10.jpg" fills scene 10). Pure, shared by client and server.
 *
 * sceneId is the scene NUMBER shown in the editor (1-based), so it matches what the user sees. The
 * import maps numbers with the scene order at import time; the internal id ("s_xxx") is accepted too.
 */

export type GoogleSearchItem = { sceneId: number; searchTerm: string };

export function pendingGoogleScenes(scenes: Scene[]) {
  return scenes.filter((s) => s.pendingGoogle && !s.asset);
}

/** Scenes with no media that are not Google scenes: no automatic source found anything for them. */
export function missingMediaScenes(scenes: Scene[]) {
  return scenes.filter((s) => !s.asset && !s.pendingGoogle);
}

export function searchTermFor(scene: Scene) {
  return (scene.query?.trim() || scene.keywords.join(" ").trim() || scene.text.trim()).replace(/\s+/g, " ");
}

export function exportGoogleSearches(scenes: Scene[]): GoogleSearchItem[] {
  return scenes.flatMap((s, i) => (s.pendingGoogle && !s.asset ? [{ sceneId: i + 1, searchTerm: searchTermFor(s) }] : []));
}

/** Same JSON shape for the scenes with no media (not Google ones): numbers as shown in the editor. */
export function exportMissingSearches(scenes: Scene[]): GoogleSearchItem[] {
  return scenes.flatMap((s, i) => (!s.asset && !s.pendingGoogle ? [{ sceneId: i + 1, searchTerm: searchTermFor(s) }] : []));
}

/** Number → internal id for every scene ({"1": "s_ab12", ...}), plus each id mapped to itself. */
export function sceneTargets(scenes: Scene[]): Record<string, string> {
  const t: Record<string, string> = {};
  scenes.forEach((s, i) => {
    t[String(i + 1)] = s.id;
    t[s.id] = s.id;
  });
  return t;
}

/**
 * The key a ZIP entry refers to: its file name without folders or extension, trimmed.
 * "fotos/10.jpg" → "10", "Scene 010.png" / "scene_10.webp" / "escena-10.png" → "10".
 * Returns null for folders, macOS metadata and hidden files.
 */
export function entryKey(entryName: string): string | null {
  const parts = entryName.replace(/\\/g, "/").split("/");
  if (parts.some((p) => p === "__MACOSX")) return null;
  const base = parts[parts.length - 1];
  if (!base || base.startsWith(".")) return null;
  const stem = base.replace(/\.[^.]+$/, "").trim();
  if (/^s_[a-z0-9]+$/i.test(stem)) return stem;
  const m = stem.match(/^(?:scene|escena|sc|s)?[\s_\-#.]*0*(\d+)$/i);
  return m ? String(Number(m[1])) : null;
}
