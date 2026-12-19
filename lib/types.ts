export type Word = { text: string; start: number; end: number };
/** A pause in the narration (seconds). */
export type Silence = { start: number; end: number };

export type AssetType = "image" | "video";
export type Provider = "pexels" | "pixabay" | "openverse" | "wikimedia" | "brave" | "upload" | "web";

export type Asset = {
  id: string;
  provider: Provider;
  type: AssetType;
  /** URL usable by the browser / renderer. Local files are served from /api/files/... */
  src: string;
  thumb: string;
  /** Original remote URL (for stock results not downloaded yet). */
  remoteUrl?: string;
  width?: number;
  height?: number;
  duration?: number;
  credit?: string;
  pageUrl?: string;
  /** Brought in by hand from Google Images (pasted, or in the Google ZIP): framed like a Google scene. */
  origin?: "google";
};

/** Media taken from Google Images / the web by the user: pasted, imported by URL, or from the ZIP. */
export function isGoogleAsset(a: Asset | undefined) {
  return !!a && (a.origin === "google" || a.provider === "web");
}

/** Source the AI chose for a scene (provider + media type). */
export type SourceProvider = "pexels" | "pixabay" | "openverse" | "wikimedia" | "brave" | "google";
export type SourceStep = { provider: SourceProvider; type: AssetType };

/** Providers that only have images (the type of their steps is always "image"). */
export const IMAGE_ONLY_PROVIDERS: SourceProvider[] = ["openverse", "wikimedia", "brave", "google"];

export const SOURCE_PROVIDER_NAMES: Record<SourceProvider, string> = {
  pexels: "Pexels",
  pixabay: "Pixabay",
  openverse: "Openverse",
  wikimedia: "Wikimedia Commons",
  brave: "Brave (web)",
  google: "Google Imágenes",
};

export function sourceLabel(s: SourceStep) {
  const name = SOURCE_PROVIDER_NAMES[s.provider] ?? s.provider;
  return IMAGE_ONLY_PROVIDERS.includes(s.provider) ? name : `${name} ${s.type === "video" ? "video" : "imagen"}`;
}

export type Motion = "zoom-in" | "zoom-out" | "pan-left" | "pan-right" | "none";
/** "slide" = deslizar a la izquierda (nombre antiguo, se conserva por compatibilidad). */
export type Transition = "cut" | "fade" | "slide" | "slide-right" | "wipe" | "dip" | "zoom";
export const TRANSITION_LABELS: Record<Transition, string> = {
  cut: "Corte",
  fade: "Fundido",
  slide: "Deslizar ←",
  "slide-right": "Deslizar →",
  wipe: "Cortinilla",
  dip: "Fundido a negro",
  zoom: "Zoom",
};
export const MOTION_LABELS: Record<Motion, string> = {
  "zoom-in": "Acercar",
  "zoom-out": "Alejar",
  "pan-left": "Paneo ←",
  "pan-right": "Paneo →",
  none: "Sin movimiento",
};

// ---------- Textos destacados (rótulos en pantalla) ----------
// Taxonomía tomada del editor de Autake: "Texto destacado" con variantes
// Titular, Ficha de persona, Lugar, Cifra, Fecha, Línea temporal, Comparación, Lista, Cita, Frase.

export type HighlightKind =
  | "headline" // Titular: frase clave con hasta 3 palabras resaltadas
  | "profile" // Ficha de persona/personaje/autor: nombre + cargo + años
  | "place" // Lugar: nombre + región/país + bandera
  | "number" // Cifra: dato numérico animado ("50 %", "10.994 m", "3 millones")
  | "date" // Fecha: "1989", "9 de noviembre de 1989"
  | "timeline" // Línea temporal: año + qué ocurrió
  | "compare" // Comparación: 2 elementos etiqueta/valor
  | "list" // Lista: 2-3 datos
  | "quote" // Cita: frase textual + quién lo dijo
  | "phrase"; // Frase: palabra o frase corta de impacto

export const HIGHLIGHT_KINDS: HighlightKind[] = [
  "headline", "profile", "place", "number", "date", "timeline", "compare", "list", "quote", "phrase",
];

export const HIGHLIGHT_LABELS: Record<HighlightKind, string> = {
  headline: "Titular",
  profile: "Ficha de persona",
  place: "Lugar",
  number: "Cifra",
  date: "Fecha",
  timeline: "Línea temporal",
  compare: "Comparación",
  list: "Lista",
  quote: "Cita",
  phrase: "Frase",
};

/** Label and placeholder of secondaryText per kind (null = not used). */
export const HIGHLIGHT_SECONDARY: Partial<Record<HighlightKind, [string, string]>> = {
  profile: ["Cargo o descripción", "Líder del cartel de Medellín"],
  place: ["Región o país", "Antioquia, Colombia"],
  timeline: ["Qué ocurrió", "Cae el muro de Berlín"],
  quote: ["Quién lo dijo", "Nombre de la persona"],
  number: ["Qué mide (opcional)", "de profundidad"],
  date: ["Qué pasó (opcional)", "Firma del tratado"],
};

export type HighlightPosition =
  | "center" | "center-left" | "center-right"
  | "top-center" | "bottom-center"
  | "top-left" | "top-right" | "bottom-left" | "bottom-right";

export const HIGHLIGHT_POSITIONS: Record<HighlightPosition, string> = {
  center: "Centro",
  "center-left": "Centro izquierda",
  "center-right": "Centro derecha",
  "top-center": "Arriba",
  "bottom-center": "Abajo",
  "top-left": "Arriba izquierda",
  "top-right": "Arriba derecha",
  "bottom-left": "Abajo izquierda",
  "bottom-right": "Abajo derecha",
};

export type HighlightItem = { label: string; value: string };

export type Highlight = {
  id: string;
  kind: HighlightKind;
  /** Main text: name, place, "50 %", "1989", the headline, the quote… */
  text: string;
  secondaryText?: string;
  /** headline: up to 3 words/phrases of `text` drawn in the accent color. */
  emphasis?: string[];
  /** profile: years, e.g. "1949–1993". */
  tag?: string;
  /** place: ISO 3166-1 alpha-2 for the flag, e.g. "CO". */
  countryCode?: string;
  /** compare: exactly 2; list: 2-3. */
  items?: HighlightItem[];
  /** Absolute seconds in the narration (not relative to the scene). */
  start: number;
  end: number;
  position: HighlightPosition;
  /** Scene that contains `start` when it was created (hint for the UI; times are what count). */
  sceneId?: string;
};

// ---------- Look visual (plantilla, paleta, estilo) ----------

/** Design family of the rótulos/titles. */
export type HighlightTemplate = "documental" | "noticias" | "deportivo" | "elegante" | "neon" | "minimal";
export const TEMPLATE_LABELS: Record<HighlightTemplate, string> = {
  documental: "Documental",
  noticias: "Noticiero",
  deportivo: "Deportivo",
  elegante: "Elegante",
  neon: "Neón",
  minimal: "Minimalista",
};

export type ColorGrade = "none" | "warm" | "cool" | "bw" | "vintage" | "vivid" | "teal-orange";
export const GRADE_LABELS: Record<ColorGrade, string> = {
  none: "Natural",
  warm: "Cálido",
  cool: "Frío",
  bw: "Blanco y negro",
  vintage: "Vintage",
  vivid: "Vívido",
  "teal-orange": "Cine (teal & orange)",
};

export type Palette = {
  /** Accent: bars, emphasis words, icons. */
  primary: string;
  /** Second accent (badges, compare B). */
  secondary: string;
  /** Text on panels. */
  text: string;
  /** Panel background (may include alpha, e.g. "#000000cc"). */
  panel: string;
};

export type Look = {
  template: HighlightTemplate;
  palette: Palette;
  grade: ColorGrade;
  vignette: boolean;
  letterbox: boolean;
  grain: boolean;
  /** Frames of overlap for non-cut transitions. */
  transitionFrames: number;
  /** Font for rótulos (titles use it; secondary lines use Inter). */
  fontFamily: FontName;
};

// ---------- Canales y presets ----------

export type HighlightDensity = "ninguna" | "baja" | "media" | "alta";
export const DENSITY_LABELS: Record<HighlightDensity, string> = {
  ninguna: "Sin textos destacados",
  baja: "Pocos (solo lo esencial)",
  media: "Normal",
  alta: "Muchos",
};

export type ChannelPreset = {
  /** Rotation of transitions applied to scenes in order. */
  transitions: Transition[];
  /** Rotation of camera motions applied to scenes in order. */
  motions: Motion[];
  /** Rótulos: which kinds the AI may detect and how many. */
  highlights: { kinds: HighlightKind[]; density: HighlightDensity };
  /** Letras: subtitle style. */
  subtitles: SubtitleStyle;
  /** Plantilla + paleta + estilo. */
  look: Look;
  /** Free text guiding the AI (tone, what to show), e.g. "imágenes de archivo, tono serio". */
  styleNotes: string;
};

export type ChannelCategory =
  | "documentales" | "historia" | "misterio" | "true-crime" | "ciencia" | "naturaleza"
  | "famosos" | "noticias" | "vehiculos" | "deportes" | "tecnologia" | "finanzas"
  | "curiosidades" | "viajes" | "motivacion" | "videojuegos" | "otro";

export type Channel = {
  id: string;
  name: string;
  description: string;
  category: ChannelCategory;
  preset: ChannelPreset;
  brand: Brand;
  createdAt: string;
  updatedAt: string;
};

export type Scene = {
  id: string;
  start: number;
  end: number;
  text: string;
  keywords: string[];
  mediaType: AssetType;
  asset?: Asset;
  alternatives: Asset[];
  motion: Motion;
  transition: Transition;
  /** Legacy single centered text; new projects use Project.highlights. */
  overlayText?: string;
  /** Source the AI chose for this scene (or the rules, without AI). */
  source?: SourceStep;
  /** Specific search in the video's language (people, places, events), e.g. "Pablo Escobar 1989". */
  query?: string;
  /** Why that source, short: "Personaje: Pablo Escobar". */
  sourceReason?: string;
  /** The scene goes to Google Images: the user picks the image by hand. */
  pendingGoogle?: boolean;
  /** How the image fills the frame; "auto" (default) = framed for Google images, fill otherwise. */
  framing?: SceneFraming;
  /** Piece k (1, 2…) of a longer scene split to the 6-s limit: the stock step takes its k-th result. */
  splitPart?: number;
};

export type SceneFraming = "auto" | "fill" | "framed";
export const FRAMING_LABELS: Record<SceneFraming, string> = {
  auto: "Automático (enmarcada si la imagen viene de Google)",
  fill: "Pantalla completa",
  framed: "Enmarcada sobre fondo desenfocado",
};

/**
 * Resolved framing: "framed" = Blurred Background Fill (the same image, enlarged and blurred, fills
 * 16:9) + Framed Image Overlay (the whole image, uncropped, with border and shadow). Only for images.
 */
export function framingFor(scene: Pick<Scene, "framing" | "source" | "asset">): "fill" | "framed" {
  if (scene.asset?.type !== "image") return "fill";
  if (scene.framing === "fill" || scene.framing === "framed") return scene.framing;
  return isGoogleAsset(scene.asset) || scene.source?.provider === "google" ? "framed" : "fill";
}

export type SubtitlePreset = "karaoke" | "word" | "block" | "none";

export type SubtitleStyle = {
  preset: SubtitlePreset;
  fontFamily: FontName;
  fontSize: number;
  color: string;
  highlightColor: string;
  strokeColor: string;
  strokeWidth: number;
  position: "bottom" | "center" | "top";
  wordsPerLine: number;
  uppercase: boolean;
  background: boolean;
};

export type Brand = {
  logo?: string;
  logoPosition: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  logoSize: number;
  logoOpacity: number;
  accentColor: string;
  fontFamily: FontName;
};

export type MusicTrack = { src: string; name?: string; /** seconds; 0 = unknown (old projects) */ duration: number };

export type Music = {
  /** Background tracks, played in order and repeated: 1 → 2 → … → 1 → 2 … (one track just loops). */
  tracks?: MusicTrack[];
  /** Old single-track field, read as tracks[0] when `tracks` is missing. */
  src?: string;
  name?: string;
  volume: number;
  duckVolume: number;
};

/** The music playlist, also for projects saved before playlists existed. */
export function musicTracks(m: Music | undefined): MusicTrack[] {
  if (!m) return [];
  if (Array.isArray(m.tracks)) return m.tracks.filter((t) => t && typeof t.src === "string" && t.src);
  return m.src ? [{ src: m.src, name: m.name, duration: 0 }] : [];
}

/**
 * When each track plays (seconds), repeating the list until `total`. A track of unknown length
 * (old projects) is looped on its own for the whole video, like before.
 */
export function musicSchedule(tracks: MusicTrack[], total: number): { track: MusicTrack; start: number; end: number }[] {
  if (!tracks.length || total <= 0) return [];
  if (tracks.some((t) => !(t.duration > 0))) return [{ track: tracks[0], start: 0, end: total }];
  const out: { track: MusicTrack; start: number; end: number }[] = [];
  let t = 0;
  for (let i = 0; t < total && i < 10_000; i++) {
    const track = tracks[i % tracks.length];
    const len = Math.max(1, track.duration);
    out.push({ track, start: t, end: Math.min(total, t + len) });
    t += len;
  }
  return out;
}

export type ProjectStatus =
  | "uploaded"
  | "transcribing"
  | "scening"
  | "stock"
  | "ready"
  | "error";

export type RenderState = {
  status: "idle" | "queued" | "bundling" | "rendering" | "done" | "error";
  progress: number;
  output?: string;
  error?: string;
  /** What the render is on right now, e.g. "parte 3 de 13" or "preparando clips pesados 4/39". */
  detail?: string;
  updatedAt?: string;
};

export type SceneAI = "claude" | "codex" | "none";

export type Project = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  status: ProjectStatus;
  statusMessage?: string;
  error?: string;
  language: string;
  sceneAI: SceneAI;
  /** Model/effort for sceneAI ("" or undefined = the CLI's default). */
  aiModel?: string;
  aiEffort?: string;
  sceneAIUsed?: string;
  /** Channel this video belongs to (null/undefined = sin canal). */
  channelId?: string;
  /** Snapshot of the channel preset when the project was created; the pipeline reads it. */
  preset?: ChannelPreset;
  /** Visual look used by the renderer (editable per video). */
  look: Look;
  /** Textos destacados detectados por la IA o añadidos a mano. */
  highlights: Highlight[];
  audio: { src: string; duration: number };
  /** The author's narration text: its words replace Whisper's (with Whisper's timings). */
  script?: string;
  /** How the script matched the audio; applied=false → Whisper's words were kept. */
  scriptAlign?: { matched: number; total: number; applied: boolean };
  /** Pauses detected in the audio (Silero VAD + energy); scene cuts fall inside them. */
  silences?: Silence[];
  words: Word[];
  scenes: Scene[];
  subtitles: SubtitleStyle;
  brand: Brand;
  music: Music;
  render: RenderState;
};

export const FONTS = [
  "Inter",
  "Montserrat",
  "Poppins",
  "Anton",
  "Bebas Neue",
  "Oswald",
  "Roboto Slab",
] as const;
export type FontName = (typeof FONTS)[number];

export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;

export const DEFAULT_SUBTITLES: SubtitleStyle = {
  preset: "karaoke",
  fontFamily: "Montserrat",
  fontSize: 64,
  color: "#ffffff",
  highlightColor: "#ffd60a",
  strokeColor: "#000000",
  strokeWidth: 6,
  position: "bottom",
  wordsPerLine: 5,
  uppercase: false,
  background: false,
};

export const DEFAULT_BRAND: Brand = {
  logoPosition: "top-right",
  logoSize: 140,
  logoOpacity: 0.85,
  accentColor: "#ffd60a",
  fontFamily: "Montserrat",
};

export const DEFAULT_MUSIC: Music = { volume: 0.25, duckVolume: 0.08 };

export const DEFAULT_LOOK: Look = {
  template: "documental",
  palette: { primary: "#ffd60a", secondary: "#ff5a36", text: "#ffffff", panel: "#0b0b0bcc" },
  grade: "none",
  vignette: false,
  letterbox: false,
  grain: false,
  transitionFrames: 12,
  fontFamily: "Anton",
};

export const DEFAULT_PRESET: ChannelPreset = {
  transitions: ["fade"],
  motions: ["zoom-in", "zoom-out"],
  highlights: { kinds: [...HIGHLIGHT_KINDS], density: "media" },
  subtitles: DEFAULT_SUBTITLES,
  look: DEFAULT_LOOK,
  styleNotes: "",
};

/** Fill fields added in later versions so old project.json files keep working. */
export function normalizeProject(p: Project): Project {
  // Old files may still carry `sources` (the removed rotation) and preset.pacing/sources: dropped here.
  const { sources: _oldSources, ...rest } = p as Project & { sources?: unknown };
  void _oldSources;
  let preset = rest.preset;
  if (preset) {
    const { pacing: _pa, sources: _so, ...cleanPreset } = preset as ChannelPreset & { pacing?: unknown; sources?: unknown };
    void _pa;
    void _so;
    preset = cleanPreset;
  }
  return {
    ...rest,
    ...(preset ? { preset } : {}),
    look: { ...DEFAULT_LOOK, ...(p.look ?? {}), palette: { ...DEFAULT_LOOK.palette, ...(p.look?.palette ?? {}) } },
    highlights: Array.isArray(p.highlights) ? p.highlights : [],
    music: p.music ? { ...p.music, tracks: musicTracks(p.music), src: undefined, name: undefined } : { ...DEFAULT_MUSIC },
  };
}
