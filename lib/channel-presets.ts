// Channel types and their default presets. Pure module (no server-only): client pages import it too.
import {
  DEFAULT_LOOK,
  DEFAULT_PRESET,
  DEFAULT_SUBTITLES,
  FONTS,
  GRADE_LABELS,
  HIGHLIGHT_KINDS,
  MOTION_LABELS,
  TEMPLATE_LABELS,
  TRANSITION_LABELS,
  DENSITY_LABELS,
  type ChannelCategory,
  type ChannelPreset,
  type ColorGrade,
  type FontName,
  type HighlightDensity,
  type HighlightKind,
  type HighlightTemplate,
  type Look,
  type Motion,
  type SubtitlePreset,
  type SubtitleStyle,
  type Transition,
} from "./types";

export type CategoryInfo = {
  label: string;
  emoji: string;
  description: string;
  /** Lowercase, accent-free words (es + en) used by the heuristic when no AI answers. */
  keywords: string[];
  preset: ChannelPreset;
};

function subs(p: Partial<SubtitleStyle>): SubtitleStyle {
  return { ...DEFAULT_SUBTITLES, ...p };
}
function look(p: Partial<Look>): Look {
  return { ...DEFAULT_LOOK, ...p, palette: { ...DEFAULT_LOOK.palette, ...(p.palette ?? {}) } };
}
function preset(p: ChannelPreset): ChannelPreset {
  return p;
}

export const CHANNEL_CATEGORIES: Record<ChannelCategory, CategoryInfo> = {
  documentales: {
    label: "Documentales",
    emoji: "🎬",
    description: "Relatos largos y narrados sobre personas, lugares o hechos, con tono cinematográfico.",
    keywords: ["documental", "documentales", "documentary", "reportaje", "biografia", "biography", "investigacion", "cronica", "historia de", "la vida de", "relato"],
    preset: preset({
      transitions: ["fade", "dip"],
      motions: ["zoom-in", "pan-right", "zoom-out", "pan-left"],
      highlights: { kinds: ["profile", "place", "date", "number", "timeline", "quote"], density: "media" },
      subtitles: subs({ preset: "block", fontFamily: "Inter", fontSize: 54, highlightColor: "#f5a524", strokeWidth: 5, wordsPerLine: 7 }),
      look: look({
        template: "documental",
        palette: { primary: "#f5a524", secondary: "#d9480f", text: "#ffffff", panel: "#0b0b0bcc" },
        grade: "teal-orange",
        vignette: true,
        transitionFrames: 18,
        fontFamily: "Oswald",
      }),
      styleNotes: "Tono cinematográfico y sereno. Planos amplios, paisajes, detalles, archivo y retratos; evitar imágenes de stock demasiado alegres o publicitarias.",
    }),
  },
  historia: {
    label: "Historia",
    emoji: "🏛️",
    description: "Épocas, imperios, guerras y personajes históricos explicados con rigor.",
    keywords: ["historia", "historico", "historicos", "history", "historical", "imperio", "empire", "guerra", "war", "antigua", "ancient", "medieval", "siglo", "revolucion", "civilizacion", "batalla", "rey", "reina", "faraon", "roma", "egipto", "conquista", "independencia"],
    preset: preset({
      transitions: ["fade", "dip", "fade"],
      motions: ["zoom-in", "pan-left", "zoom-out", "pan-right"],
      highlights: { kinds: ["timeline", "date", "profile", "place", "quote", "number"], density: "media" },
      subtitles: subs({ preset: "block", fontFamily: "Roboto Slab", fontSize: 54, color: "#f4ead5", highlightColor: "#d4a24c", strokeWidth: 5, wordsPerLine: 7 }),
      look: look({
        template: "elegante",
        palette: { primary: "#d4a24c", secondary: "#8c3b2a", text: "#f4ead5", panel: "#1a1410d9" },
        grade: "vintage",
        vignette: true,
        grain: true,
        transitionFrames: 18,
        fontFamily: "Roboto Slab",
      }),
      styleNotes: "Imágenes de archivo, mapas antiguos, grabados, pinturas, ruinas, retratos y documentos. Evitar elementos modernos que rompan la época.",
    }),
  },
  misterio: {
    label: "Misterio",
    emoji: "🕯️",
    description: "Enigmas, casos sin resolver, leyendas, fenómenos extraños y lo paranormal.",
    keywords: ["misterio", "misterios", "mystery", "enigma", "paranormal", "leyenda", "leyendas", "legend", "ovni", "ufo", "fantasma", "ghost", "extrano", "inexplicable", "conspiracion", "terror", "horror", "oculto", "creepy", "sobrenatural"],
    preset: preset({
      transitions: ["dip", "fade", "dip", "zoom"],
      motions: ["zoom-in", "pan-left", "zoom-in", "pan-right"],
      highlights: { kinds: ["profile", "place", "date", "quote", "phrase"], density: "baja" },
      subtitles: subs({ preset: "karaoke", fontFamily: "Oswald", fontSize: 60, highlightColor: "#ff3b3b", strokeWidth: 6, wordsPerLine: 5, uppercase: true }),
      look: look({
        template: "documental",
        palette: { primary: "#e02424", secondary: "#7c3aed", text: "#f1f1f1", panel: "#050507e0" },
        grade: "cool",
        vignette: true,
        grain: true,
        transitionFrames: 15,
        fontFamily: "Oswald",
      }),
      styleNotes: "Atmósfera oscura y de suspenso: bosques con niebla, noche, linternas, casas abandonadas, cielos nocturnos, siluetas. Nada luminoso ni alegre.",
    }),
  },
  "true-crime": {
    label: "True crime",
    emoji: "🕵️",
    description: "Crímenes reales, investigaciones policiales, juicios y criminales famosos.",
    keywords: ["crimen", "crimenes", "crime", "true crime", "asesino", "asesinato", "murder", "killer", "policia", "police", "caso", "casos", "detective", "narco", "cartel", "mafia", "juicio", "carcel", "prision", "secuestro", "investigacion criminal"],
    preset: preset({
      transitions: ["dip", "cut", "dip", "wipe"],
      motions: ["zoom-in", "pan-right", "zoom-in", "pan-left"],
      highlights: { kinds: ["profile", "place", "date", "timeline", "quote", "number"], density: "media" },
      subtitles: subs({ preset: "karaoke", fontFamily: "Inter", fontSize: 58, highlightColor: "#ef4444", strokeWidth: 6, wordsPerLine: 5 }),
      look: look({
        template: "documental",
        palette: { primary: "#dc2626", secondary: "#facc15", text: "#ffffff", panel: "#0a0a0ae0" },
        grade: "cool",
        vignette: true,
        transitionFrames: 12,
        fontFamily: "Bebas Neue",
      }),
      styleNotes: "Tono serio y sobrio: cinta policial, patrullas, archivos, salas de interrogatorio, calles de noche, documentos y mapas. Evitar contenido gráfico o violento explícito.",
    }),
  },
  ciencia: {
    label: "Ciencia",
    emoji: "🔬",
    description: "Divulgación científica: espacio, física, biología, medicina y descubrimientos.",
    keywords: ["ciencia", "science", "cientifico", "fisica", "physics", "quimica", "biologia", "biology", "espacio", "space", "universo", "universe", "astronomia", "nasa", "planeta", "cuantica", "medicina", "cerebro", "adn", "evolucion", "divulgacion"],
    preset: preset({
      transitions: ["fade", "zoom", "fade", "slide"],
      motions: ["zoom-in", "zoom-out", "pan-right"],
      highlights: { kinds: ["number", "compare", "headline", "list", "profile", "date"], density: "media" },
      subtitles: subs({ preset: "karaoke", fontFamily: "Poppins", fontSize: 58, highlightColor: "#38bdf8", strokeWidth: 5, wordsPerLine: 5 }),
      look: look({
        template: "minimal",
        palette: { primary: "#38bdf8", secondary: "#a78bfa", text: "#ffffff", panel: "#0b1220d9" },
        grade: "cool",
        transitionFrames: 12,
        fontFamily: "Poppins",
      }),
      styleNotes: "Laboratorios, microscopía, espacio y galaxias, animaciones científicas, naturaleza a detalle, científicos trabajando. Imágenes nítidas y limpias.",
    }),
  },
  naturaleza: {
    label: "Naturaleza",
    emoji: "🌿",
    description: "Animales, ecosistemas, océanos y paisajes del planeta.",
    keywords: ["naturaleza", "nature", "animal", "animales", "animals", "wildlife", "fauna", "flora", "oceano", "ocean", "selva", "bosque", "planeta", "ecologia", "medio ambiente", "mar", "pajaros", "insectos", "safari"],
    preset: preset({
      transitions: ["fade"],
      motions: ["pan-right", "zoom-in", "pan-left", "zoom-out"],
      highlights: { kinds: ["place", "number", "headline", "compare"], density: "baja" },
      subtitles: subs({ preset: "block", fontFamily: "Poppins", fontSize: 54, highlightColor: "#86efac", strokeWidth: 5, wordsPerLine: 7 }),
      look: look({
        template: "minimal",
        palette: { primary: "#4ade80", secondary: "#facc15", text: "#ffffff", panel: "#0a1a10cc" },
        grade: "warm",
        vignette: false,
        transitionFrames: 24,
        fontFamily: "Montserrat",
      }),
      styleNotes: "Planos de naturaleza en alta calidad: fauna en su hábitat, tomas aéreas, macro, agua, luz natural. Preferir video sobre fotos.",
    }),
  },
  famosos: {
    label: "Famosos",
    emoji: "⭐",
    description: "Celebridades, biografías de estrellas, chismes y la vida de los famosos.",
    keywords: ["famosos", "famoso", "celebridad", "celebridades", "celebrity", "celebrities", "estrella", "estrellas", "star", "hollywood", "actor", "actriz", "cantante", "singer", "farandula", "chisme", "gossip", "influencer", "biografia", "fama"],
    preset: preset({
      transitions: ["fade", "zoom", "slide", "fade"],
      motions: ["zoom-in", "zoom-out", "pan-right"],
      highlights: { kinds: ["profile", "quote", "date", "number", "headline"], density: "media" },
      subtitles: subs({ preset: "karaoke", fontFamily: "Montserrat", fontSize: 62, highlightColor: "#f9a8d4", strokeWidth: 6, wordsPerLine: 4 }),
      look: look({
        template: "elegante",
        palette: { primary: "#e8b04b", secondary: "#ec4899", text: "#ffffff", panel: "#140b10d9" },
        grade: "warm",
        vignette: true,
        transitionFrames: 12,
        fontFamily: "Montserrat",
      }),
      styleNotes: "Alfombras rojas, flashes, escenarios, mansiones, lujo, fans, retratos. Glamour y brillo; evitar escenas genéricas de oficina.",
    }),
  },
  noticias: {
    label: "Noticias",
    emoji: "📰",
    description: "Actualidad, política, economía y sucesos contados con formato informativo.",
    keywords: ["noticias", "noticia", "news", "actualidad", "politica", "politics", "informativo", "periodismo", "journalism", "ultima hora", "breaking", "gobierno", "elecciones", "mundo", "internacional", "sucesos", "diario"],
    preset: preset({
      transitions: ["cut", "wipe", "cut", "slide"],
      motions: ["zoom-in", "pan-right", "zoom-out", "pan-left"],
      highlights: { kinds: ["headline", "quote", "number", "place", "date", "profile"], density: "alta" },
      subtitles: subs({ preset: "block", fontFamily: "Inter", fontSize: 54, color: "#ffffff", highlightColor: "#ef4444", strokeWidth: 0, wordsPerLine: 7, background: true }),
      look: look({
        template: "noticias",
        palette: { primary: "#dc2626", secondary: "#1d4ed8", text: "#ffffff", panel: "#0f172ae6" },
        grade: "none",
        transitionFrames: 8,
        fontFamily: "Oswald",
      }),
      styleNotes: "Estilo informativo: edificios de gobierno, ruedas de prensa, ciudades, multitudes, mapas, gráficos y periódicos. Neutral y directo.",
    }),
  },
  vehiculos: {
    label: "Vehículos",
    emoji: "🏎️",
    description: "Autos, motos, aviones y todo lo que tenga motor: reseñas, historia y comparativas.",
    keywords: ["autos", "auto", "coches", "coche", "carros", "carro", "cars", "car", "vehiculos", "vehicle", "motos", "moto", "motorcycle", "motor", "supercar", "deportivo", "ferrari", "lamborghini", "tesla", "aviones", "camiones", "tuning", "racing", "automovil"],
    preset: preset({
      transitions: ["zoom", "slide", "slide-right", "cut"],
      motions: ["pan-right", "zoom-in", "pan-left", "zoom-out"],
      highlights: { kinds: ["number", "compare", "list", "headline", "date"], density: "alta" },
      subtitles: subs({ preset: "word", fontFamily: "Bebas Neue", fontSize: 84, highlightColor: "#f97316", strokeWidth: 8, wordsPerLine: 3, uppercase: true }),
      look: look({
        template: "deportivo",
        palette: { primary: "#f97316", secondary: "#e5e7eb", text: "#ffffff", panel: "#0a0a0ae6" },
        grade: "vivid",
        transitionFrames: 8,
        fontFamily: "Bebas Neue",
      }),
      styleNotes: "Autos en movimiento, tomas de pista y carretera, detalles de motor, llantas, interiores, velocímetros. Mucho video y acción.",
    }),
  },
  deportes: {
    label: "Deportes",
    emoji: "⚽",
    description: "Fútbol, básquet, atletas, partidos históricos y estadísticas deportivas.",
    keywords: ["deportes", "deporte", "sports", "sport", "futbol", "football", "soccer", "basket", "basquet", "nba", "tenis", "boxeo", "ufc", "atleta", "athlete", "mundial", "olimpicos", "liga", "champions", "jugador", "gol", "messi", "ronaldo", "beisbol", "f1", "formula 1"],
    preset: preset({
      transitions: ["cut", "zoom", "slide", "cut", "wipe"],
      motions: ["zoom-in", "pan-right", "zoom-in", "pan-left"],
      highlights: { kinds: ["number", "compare", "profile", "date", "headline"], density: "alta" },
      subtitles: subs({ preset: "word", fontFamily: "Anton", fontSize: 88, highlightColor: "#facc15", strokeWidth: 8, wordsPerLine: 3, uppercase: true }),
      look: look({
        template: "deportivo",
        palette: { primary: "#facc15", secondary: "#22c55e", text: "#ffffff", panel: "#05070de6" },
        grade: "vivid",
        transitionFrames: 6,
        fontFamily: "Anton",
      }),
      styleNotes: "Estadios, aficionados, balones, entrenamientos, celebraciones, acción deportiva en cámara lenta. Energía alta.",
    }),
  },
  tecnologia: {
    label: "Tecnología",
    emoji: "💻",
    description: "Gadgets, inteligencia artificial, internet, empresas tecnológicas y el futuro.",
    keywords: ["tecnologia", "technology", "tech", "gadgets", "inteligencia artificial", "ia", "ai", "software", "apple", "google", "smartphone", "celular", "computadora", "internet", "programacion", "robot", "robots", "futuro", "startup", "silicon valley", "hardware"],
    preset: preset({
      transitions: ["slide", "zoom", "cut", "slide-right"],
      motions: ["zoom-in", "pan-right", "zoom-out"],
      highlights: { kinds: ["number", "compare", "list", "headline", "profile"], density: "media" },
      subtitles: subs({ preset: "karaoke", fontFamily: "Poppins", fontSize: 60, highlightColor: "#22d3ee", strokeWidth: 6, wordsPerLine: 4 }),
      look: look({
        template: "neon",
        palette: { primary: "#22d3ee", secondary: "#a855f7", text: "#ffffff", panel: "#070b14e0" },
        grade: "cool",
        transitionFrames: 10,
        fontFamily: "Montserrat",
      }),
      styleNotes: "Circuitos, pantallas, código, centros de datos, oficinas modernas, gadgets en primer plano, luces de neón. Estética futurista y limpia.",
    }),
  },
  finanzas: {
    label: "Finanzas",
    emoji: "💰",
    description: "Dinero, inversión, economía, negocios y emprendimiento.",
    keywords: ["finanzas", "finance", "dinero", "money", "inversion", "invertir", "investing", "economia", "economy", "bolsa", "acciones", "stocks", "cripto", "crypto", "bitcoin", "negocios", "business", "emprendimiento", "millonario", "riqueza", "ahorro", "empresa", "empresas"],
    preset: preset({
      transitions: ["slide", "fade", "wipe"],
      motions: ["zoom-in", "pan-right", "zoom-out"],
      highlights: { kinds: ["number", "compare", "list", "date", "headline", "profile"], density: "alta" },
      subtitles: subs({ preset: "karaoke", fontFamily: "Montserrat", fontSize: 58, highlightColor: "#4ade80", strokeWidth: 6, wordsPerLine: 5 }),
      look: look({
        template: "minimal",
        palette: { primary: "#22c55e", secondary: "#eab308", text: "#ffffff", panel: "#06140ce0" },
        grade: "none",
        transitionFrames: 10,
        fontFamily: "Montserrat",
      }),
      styleNotes: "Gráficos bursátiles, billetes y monedas, rascacielos, oficinas, reuniones de negocios, calculadoras. Profesional y confiable.",
    }),
  },
  curiosidades: {
    label: "Curiosidades",
    emoji: "🤯",
    description: "Datos sorprendentes, rankings, «¿sabías que…?» y explicaciones rápidas.",
    keywords: ["curiosidades", "curiosidad", "curious", "facts", "datos", "sabias que", "top", "ranking", "increible", "sorprendente", "explicado", "explained", "por que", "why", "cosas", "dato", "fun facts", "trivia"],
    preset: preset({
      transitions: ["zoom", "slide", "cut", "slide-right", "wipe"],
      motions: ["zoom-in", "zoom-out", "pan-right", "pan-left"],
      highlights: { kinds: ["phrase", "number", "headline", "list", "compare"], density: "alta" },
      subtitles: subs({ preset: "word", fontFamily: "Montserrat", fontSize: 80, highlightColor: "#fde047", strokeWidth: 8, wordsPerLine: 3, uppercase: true }),
      look: look({
        template: "deportivo",
        palette: { primary: "#fde047", secondary: "#f472b6", text: "#ffffff", panel: "#111827e6" },
        grade: "vivid",
        transitionFrames: 8,
        fontFamily: "Anton",
      }),
      styleNotes: "Imágenes llamativas, coloridas y muy literales a lo que se narra. Ritmo ágil; cada dato con una imagen clara.",
    }),
  },
  viajes: {
    label: "Viajes",
    emoji: "✈️",
    description: "Destinos, países, ciudades, culturas y guías de viaje.",
    keywords: ["viajes", "viaje", "travel", "turismo", "tourism", "destinos", "destino", "paises", "pais", "ciudades", "ciudad", "cultura", "playa", "playas", "aventura", "mochilero", "vacaciones", "guia", "lugares"],
    preset: preset({
      transitions: ["fade", "slide", "zoom", "slide-right"],
      motions: ["pan-right", "zoom-in", "pan-left", "zoom-out"],
      highlights: { kinds: ["place", "list", "number", "headline", "compare"], density: "media" },
      subtitles: subs({ preset: "karaoke", fontFamily: "Poppins", fontSize: 60, highlightColor: "#2dd4bf", strokeWidth: 6, wordsPerLine: 5 }),
      look: look({
        template: "minimal",
        palette: { primary: "#14b8a6", secondary: "#fb923c", text: "#ffffff", panel: "#06161acc" },
        grade: "warm",
        transitionFrames: 14,
        fontFamily: "Bebas Neue",
      }),
      styleNotes: "Tomas aéreas de ciudades y paisajes, calles con gente, comida local, monumentos, playas y montañas. Luminoso e inspirador.",
    }),
  },
  motivacion: {
    label: "Motivación",
    emoji: "🔥",
    description: "Desarrollo personal, disciplina, éxito, hábitos y frases que inspiran.",
    keywords: ["motivacion", "motivation", "motivacional", "inspiracion", "inspiration", "exito", "success", "disciplina", "habitos", "habits", "desarrollo personal", "superacion", "mentalidad", "mindset", "productividad", "estoicismo", "filosofia", "reflexion", "autoayuda"],
    preset: preset({
      transitions: ["fade", "dip", "zoom"],
      motions: ["zoom-in", "zoom-in", "pan-right"],
      highlights: { kinds: ["quote", "phrase", "headline", "profile"], density: "media" },
      subtitles: subs({ preset: "word", fontFamily: "Bebas Neue", fontSize: 86, highlightColor: "#fbbf24", strokeWidth: 7, wordsPerLine: 3, uppercase: true }),
      look: look({
        template: "elegante",
        palette: { primary: "#fbbf24", secondary: "#f87171", text: "#ffffff", panel: "#0a0a0ad9" },
        grade: "teal-orange",
        vignette: true,
        letterbox: true,
        transitionFrames: 16,
        fontFamily: "Bebas Neue",
      }),
      styleNotes: "Atletas entrenando, amaneceres, cimas de montaña, personas trabajando duro, siluetas al atardecer. Épico y emocional.",
    }),
  },
  videojuegos: {
    label: "Videojuegos",
    emoji: "🎮",
    description: "Gaming, lore de juegos, consolas, esports y la historia de los videojuegos.",
    keywords: ["videojuegos", "videojuego", "video games", "gaming", "gamer", "juegos", "games", "consola", "playstation", "xbox", "nintendo", "esports", "minecraft", "fortnite", "lore", "retro", "pc gaming", "steam", "zelda", "mario", "pokemon"],
    preset: preset({
      transitions: ["zoom", "cut", "slide", "wipe"],
      motions: ["zoom-in", "pan-right", "zoom-out", "pan-left"],
      highlights: { kinds: ["list", "compare", "number", "date", "headline", "phrase"], density: "alta" },
      subtitles: subs({ preset: "word", fontFamily: "Anton", fontSize: 84, highlightColor: "#a3e635", strokeWidth: 8, wordsPerLine: 3, uppercase: true }),
      look: look({
        template: "neon",
        palette: { primary: "#a3e635", secondary: "#e879f9", text: "#ffffff", panel: "#0b0614e6" },
        grade: "vivid",
        transitionFrames: 8,
        fontFamily: "Bebas Neue",
      }),
      styleNotes: "Setups gamer con luces RGB, mandos, consolas, pantallas, salas de esports, pixel art y estética retro. Colores intensos.",
    }),
  },
  otro: {
    label: "Otro",
    emoji: "✨",
    description: "Un estilo general y equilibrado que puedes ajustar a tu gusto.",
    keywords: [],
    preset: DEFAULT_PRESET,
  },
};

export const CATEGORY_IDS = Object.keys(CHANNEL_CATEGORIES) as ChannelCategory[];

export function isCategory(v: unknown): v is ChannelCategory {
  return typeof v === "string" && v in CHANNEL_CATEGORIES;
}

/** Deep copy of the preset proposed for a channel type. */
export function presetFor(category: ChannelCategory): ChannelPreset {
  return structuredClone(CHANNEL_CATEGORIES[category]?.preset ?? DEFAULT_PRESET);
}

function fold(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Best 3 types by keyword hits in the name (weighted ×2) and description. Always returns 3. */
export function heuristicCategories(name: string, description: string): ChannelCategory[] {
  const n = ` ${fold(name)} `;
  const d = ` ${fold(description)} `;
  const scored = CATEGORY_IDS.filter((c) => c !== "otro").map((c, order) => {
    let score = 0;
    for (const k of CHANNEL_CATEGORIES[c].keywords) {
      const needle = ` ${k} `;
      if (n.includes(needle)) score += 2;
      if (d.includes(needle)) score += 1;
    }
    return { c, score, order };
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  const hits: ChannelCategory[] = scored.filter((s) => s.score > 0).map((s) => s.c);
  const fill: ChannelCategory[] = ["documentales", "curiosidades", "otro"];
  for (const f of fill) if (hits.length < 3 && !hits.includes(f)) hits.push(f);
  return hits.slice(0, 3);
}

// ---------- validation of presets coming from the client ----------

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fb: T): T => (allowed.includes(v as T) ? (v as T) : fb);
const color = (v: unknown, fb: string) => (typeof v === "string" && HEX.test(v) ? v : fb);
const num = (v: unknown, min: number, max: number, fb: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fb;
const bool = (v: unknown, fb: boolean) => (typeof v === "boolean" ? v : fb);
function list<T extends string>(v: unknown, allowed: readonly T[], fb: T[], max = 12, unique = false): T[] {
  if (!Array.isArray(v)) return [...fb];
  let out = v.filter((x): x is T => allowed.includes(x as T));
  if (unique) out = [...new Set(out)];
  out = out.slice(0, max);
  return out.length ? out : [...fb];
}

const TRANSITIONS = Object.keys(TRANSITION_LABELS) as Transition[];
const MOTIONS = Object.keys(MOTION_LABELS) as Motion[];
const DENSITIES = Object.keys(DENSITY_LABELS) as HighlightDensity[];
const TEMPLATES = Object.keys(TEMPLATE_LABELS) as HighlightTemplate[];
const GRADES = Object.keys(GRADE_LABELS) as ColorGrade[];
const SUB_PRESETS: SubtitlePreset[] = ["karaoke", "word", "block", "none"];
const POSITIONS: SubtitleStyle["position"][] = ["bottom", "center", "top"];

export function parseSubtitleStyle(raw: unknown, fb: SubtitleStyle = DEFAULT_SUBTITLES): SubtitleStyle {
  const s = obj(raw);
  return {
    preset: oneOf(s.preset, SUB_PRESETS, fb.preset),
    fontFamily: oneOf<FontName>(s.fontFamily, FONTS, fb.fontFamily),
    fontSize: num(s.fontSize, 24, 160, fb.fontSize),
    color: color(s.color, fb.color),
    highlightColor: color(s.highlightColor, fb.highlightColor),
    strokeColor: color(s.strokeColor, fb.strokeColor),
    strokeWidth: num(s.strokeWidth, 0, 20, fb.strokeWidth),
    position: oneOf(s.position, POSITIONS, fb.position),
    wordsPerLine: Math.round(num(s.wordsPerLine, 1, 12, fb.wordsPerLine)),
    uppercase: bool(s.uppercase, fb.uppercase),
    background: bool(s.background, fb.background),
  };
}

export function parseLook(raw: unknown, fb: Look = DEFAULT_LOOK): Look {
  const l = obj(raw);
  const p = obj(l.palette);
  return {
    template: oneOf(l.template, TEMPLATES, fb.template),
    palette: {
      primary: color(p.primary, fb.palette.primary),
      secondary: color(p.secondary, fb.palette.secondary),
      text: color(p.text, fb.palette.text),
      panel: color(p.panel, fb.palette.panel),
    },
    grade: oneOf(l.grade, GRADES, fb.grade),
    vignette: bool(l.vignette, fb.vignette),
    letterbox: bool(l.letterbox, fb.letterbox),
    grain: bool(l.grain, fb.grain),
    transitionFrames: Math.round(num(l.transitionFrames, 0, 45, fb.transitionFrames)),
    fontFamily: oneOf<FontName>(l.fontFamily, FONTS, fb.fontFamily),
  };
}

/** Deep-validate a preset from the client; every bad field falls back to `fallback`'s value. */
export function parseChannelPreset(raw: unknown, fallback: ChannelPreset = DEFAULT_PRESET): ChannelPreset {
  const r = obj(raw);
  const h = obj(r.highlights);
  return {
    transitions: list(r.transitions, TRANSITIONS, fallback.transitions),
    motions: list(r.motions, MOTIONS, fallback.motions),
    highlights: {
      // An empty list is valid here (density "ninguna" or user unchecked everything).
      kinds: Array.isArray(h.kinds)
        ? [...new Set(h.kinds.filter((k): k is HighlightKind => HIGHLIGHT_KINDS.includes(k as HighlightKind)))]
        : [...fallback.highlights.kinds],
      density: oneOf(h.density, DENSITIES, fallback.highlights.density),
    },
    subtitles: parseSubtitleStyle(r.subtitles, fallback.subtitles),
    look: parseLook(r.look, fallback.look),
    styleNotes: typeof r.styleNotes === "string" ? r.styleNotes.slice(0, 1000) : fallback.styleNotes,
  };
}

/** Hex "#rrggbbaa" → [#rrggbb, alpha 0..1]. */
export function splitAlpha(hex: string): [string, number] {
  if (/^#[0-9a-fA-F]{8}$/.test(hex)) return [hex.slice(0, 7), parseInt(hex.slice(7, 9), 16) / 255];
  if (/^#[0-9a-fA-F]{3}$/.test(hex)) return [`#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`, 1];
  return [hex.slice(0, 7), 1];
}
export function joinAlpha(hex: string, alpha: number) {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `${hex.slice(0, 7)}${a}`;
}
