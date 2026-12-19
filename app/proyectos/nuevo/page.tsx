"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AvailableSources } from "@/components/AvailableSources";
import { TrackOrderList, moveItem, playlistHint } from "@/components/TrackOrderList";
import { AIPicker, savedAIChoice } from "@/components/AIPicker";
import type { AIChoice } from "@/lib/ai-models";
import { PaletteSwatches } from "@/components/channels/CategoryCard";
import { CHANNEL_CATEGORIES } from "@/lib/channel-presets";
import { DENSITY_LABELS, HIGHLIGHT_LABELS, TEMPLATE_LABELS, type Channel } from "@/lib/types";

const PRESETS = [
  { id: "karaoke", name: "Karaoke", desc: "La palabra que suena se resalta" },
  { id: "word", name: "Palabra a palabra", desc: "Una palabra grande cada vez" },
  { id: "block", name: "Clásico", desc: "Frases completas, sin resaltado" },
  { id: "none", name: "Sin subtítulos", desc: "" },
];

export default function NewProjectPage() {
  // useSearchParams needs a Suspense boundary in Next 15.
  return (
    <Suspense fallback={<main className="p-10 text-white/40">Cargando…</main>}>
      <NewProject />
    </Suspense>
  );
}

function NewProject() {
  const router = useRouter();
  const params = useSearchParams();
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [channelId, setChannelId] = useState(params.get("canal") ?? "");
  const [audio, setAudio] = useState<File | null>(null);
  const [music, setMusic] = useState<File[]>([]);
  const [script, setScript] = useState("");
  const [scriptMsg, setScriptMsg] = useState("");
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("es");
  const [ai, setAI] = useState<AIChoice>({ engine: "claude" });
  useEffect(() => setAI(savedAIChoice()), []);
  const [preset, setPreset] = useState("karaoke");
  const [keys, setKeys] = useState<Record<string, boolean> | null>(null);
  const [busy, setBusy] = useState(false);

  const channel = channels?.find((c) => c.id === channelId) ?? null;

  /** A channel pre-fills the subtitles from its preset. */
  const applyChannel = (c: Channel | null) => setPreset(c ? c.preset.subtitles.preset : "karaoke");

  // Load the channels (and the one from ?canal=), and learn which stock APIs have keys.
  useEffect(() => {
    const initial = params.get("canal") ?? "";
    fetch("/api/channels")
      .then((r) => r.json())
      .then((list: Channel[]) => {
        setChannels(list);
        const c = list.find((x) => x.id === initial) ?? null;
        if (!c && initial) setChannelId("");
        applyChannel(c);
      })
      .catch(() => {
        setChannels([]);
        setChannelId("");
        applyChannel(null);
      });
    fetch("/api/health")
      .then((r) => r.json())
      .then((h) => setKeys({ pexels: !!h.pexels, pixabay: !!h.pixabay, openverse: true, wikimedia: true, brave: !!h.brave }))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!audio) return setError("Elige el audio de la narración.");
    setBusy(true);
    setError("");
    const fd = new FormData();
    fd.set("audio", audio);
    for (const m of music) fd.append("music", m);
    if (script.trim()) fd.set("script", script);
    fd.set("name", name);
    fd.set("language", language);
    fd.set("sceneAI", ai.engine);
    if (ai.model) fd.set("aiModel", ai.model);
    if (ai.effort) fd.set("aiEffort", ai.effort);
    fd.set("subtitlePreset", preset);
    if (channel) fd.set("channelId", channel.id);
    let r: Response;
    let d: { id?: string; error?: string };
    try {
      r = await fetch("/api/projects", { method: "POST", body: fd });
      d = await r.json().catch(() => ({ error: `El servidor respondió ${r.status}.` }));
    } catch (err) {
      setBusy(false);
      return setError(
        `No se pudo contactar con el servidor (${(err as Error).message}). Abre la app en ${window.location.origin.replace(/^https:/, "http:")} con http://, comprueba que \`npm run dev\` siga corriendo y vuelve a intentarlo.`,
      );
    }
    if (!r.ok || !d.id) {
      setBusy(false);
      return setError(d.error || "No se pudo crear el proyecto.");
    }
    // The video is created in the background: back to the home page, where its card shows each step.
    router.push(`/?creado=${d.id}`);
  };

  return (
    <main className="max-w-3xl mx-auto p-6">
      <h1 className="text-2xl font-semibold mb-1">Nuevo video</h1>
      <p className="text-white/50 text-sm mb-6">
        Sube tu narración. La transcribimos con Whisper, la dividimos en escenas con IA, buscamos imágenes y videos de
        stock, y te dejamos todo listo para editar y exportar en 1080p.
      </p>

      <form onSubmit={submit} className="space-y-5">
        <section className="panel p-5 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-56">
              <label className="label">Canal</label>
              <select
                className="input"
                value={channelId}
                disabled={channels === null}
                onChange={(e) => {
                  setChannelId(e.target.value);
                  applyChannel(channels?.find((c) => c.id === e.target.value) ?? null);
                }}
              >
                <option value="">Sin canal (estilo por defecto)</option>
                {(channels ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {CHANNEL_CATEGORIES[c.category]?.emoji} {c.name}
                  </option>
                ))}
              </select>
            </div>
            <Link href="/canales/nuevo" className="btn">
              + Nuevo canal
            </Link>
          </div>
          {channel ? (
            <div className="rounded-md border border-white/10 bg-black/20 p-3 text-sm space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  {CHANNEL_CATEGORIES[channel.category]?.emoji} {CHANNEL_CATEGORIES[channel.category]?.label}
                </span>
                <PaletteSwatches
                  colors={[channel.preset.look.palette.primary, channel.preset.look.palette.secondary, channel.preset.look.palette.text]}
                  size="w-3.5 h-3.5"
                />
                <Link href={`/canales/${channel.id}`} className="ml-auto text-xs text-amber-300 hover:underline">
                  Editar el estilo del canal →
                </Link>
              </div>
              <div className="text-xs text-white/60 flex flex-wrap gap-x-4 gap-y-1">
                <span>Plantilla: {TEMPLATE_LABELS[channel.preset.look.template]}</span>
                <span>
                  Rótulos: {DENSITY_LABELS[channel.preset.highlights.density]}
                  {channel.preset.highlights.density !== "ninguna" && channel.preset.highlights.kinds.length > 0 &&
                    ` (${channel.preset.highlights.kinds.map((k) => HIGHLIGHT_LABELS[k]).join(", ")})`}
                </span>
              </div>
              <p className="text-xs text-white/40">Los subtítulos de abajo vienen del canal; puedes cambiarlos solo para este video.</p>
            </div>
          ) : (
            <p className="text-xs text-white/40">Elige un canal para usar su estilo (ritmo, transiciones, rótulos, letras y paleta).</p>
          )}
        </section>

        <section className="panel p-5 space-y-4">
          <h2 className="font-medium">1 · Narración</h2>
          <Drop file={audio} onFile={setAudio} accept="audio/*,video/mp4" label="Arrastra tu audio (mp3, wav, m4a…)" />
          <ScriptInput value={script} onChange={setScript} msg={scriptMsg} setMsg={setScriptMsg} />
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Nombre del video</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={audio?.name.replace(/\.[^.]+$/, "") || "Mi video"} />
            </div>
            <div>
              <label className="label">Idioma de la narración</label>
              <select className="input" value={language} onChange={(e) => setLanguage(e.target.value)}>
                <option value="es">Español</option>
                <option value="en">Inglés</option>
                <option value="pt">Portugués</option>
                <option value="fr">Francés</option>
                <option value="de">Alemán</option>
                <option value="it">Italiano</option>
                <option value="auto">Detectar automáticamente</option>
              </select>
            </div>
          </div>
        </section>

        <section className="panel p-5 space-y-3">
          <h2 className="font-medium">2 · Estilo de subtítulos</h2>
          <div className="grid grid-cols-4 gap-3">
            {PRESETS.map((p) => (
              <button
                type="button"
                key={p.id}
                onClick={() => setPreset(p.id)}
                className={`text-left rounded-md border p-3 ${preset === p.id ? "border-amber-400 bg-amber-400/10" : "border-white/10 hover:border-white/30"}`}
              >
                <div className="text-sm font-medium">{p.name}</div>
                <div className="text-xs text-white/50">{p.desc}</div>
              </button>
            ))}
          </div>
        </section>

        <section className="panel p-5 space-y-3">
          <h2 className="font-medium">3 · Música de fondo <span className="text-white/40 text-sm font-normal">(opcional)</span></h2>
          <MultiDrop onFiles={(fs) => setMusic((m) => [...m, ...fs.filter((f) => f.type.startsWith("audio/") || /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(f.name))])} label="Arrastra una o varias pistas libres de derechos" />
          <TrackOrderList
            rows={music.map((f, i) => ({ key: `${i}-${f.name}-${f.size}`, label: f.name, sub: `${(f.size / 1e6).toFixed(1)} MB` }))}
            onMove={(i, d) => setMusic((m) => moveItem(m, i, d))}
            onRemove={(i) => setMusic((m) => m.filter((_, j) => j !== i))}
          />
          <p className="text-xs text-white/40">
            {music.length ? playlistHint(music.length) + " " : ""}Baja de volumen automáticamente cuando hablas (ducking). Puedes cambiarla en el editor.
          </p>
        </section>

        <section className="panel p-5 space-y-3">
          <h2 className="font-medium">4 · IA para las escenas</h2>
          <AIPicker value={ai} onChange={setAI} />
          <p className="text-xs text-white/40">Usa el CLI con el que ya iniciaste sesión en el navegador; no hace falta API key. Un effort más alto piensa mejor los cortes y las fuentes, pero tarda más. Si falla, prueba el otro CLI (con su modelo por defecto) y, como último recurso, divide por frases.</p>
          <p className="text-xs text-white/40">
            Las narraciones largas se envían por partes de unos 7 minutos (2 a la vez), para que ningún modelo se quede sin tiempo.
            {ai.engine === "claude" && ["high", "xhigh", "max"].includes(ai.effort ?? "") && (
              <span className="text-amber-300/80"> Con effort {ai.effort === "high" ? "Alto" : ai.effort === "xhigh" ? "Muy alto" : "Máximo"} cada parte tarda bastante más; para videos largos, Medio suele bastar.</span>
            )}
          </p>
        </section>

        <section className="panel p-5 space-y-3">
          <h2 className="font-medium">5 · Fuentes de imágenes y videos</h2>
          <AvailableSources keys={keys} />
        </section>

        {error && <p className="text-red-400 text-sm">{error}</p>}
        <div className="flex justify-end">
          <button className="btn-primary px-5 py-2" disabled={busy || !audio}>
            {busy ? "Subiendo…" : "Crear video →"}
          </button>
        </div>
      </form>
    </main>
  );
}

function MultiDrop({ onFiles, label }: { onFiles: (f: File[]) => void; label: string }) {
  const [over, setOver] = useState(false);
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onFiles(Array.from(e.dataTransfer.files));
      }}
      className={`flex flex-col items-center justify-center border-2 border-dashed rounded-lg cursor-pointer text-sm py-5 ${over ? "border-amber-400 bg-amber-400/5" : "border-white/15 hover:border-white/30"}`}
    >
      <input
        type="file"
        accept="audio/*"
        multiple
        className="hidden"
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <span className="text-white/50">{label} o haz clic</span>
    </label>
  );
}

function Drop({ file, onFile, accept, label, small }: { file: File | null; onFile: (f: File | null) => void; accept: string; label: string; small?: boolean }) {
  const [over, setOver] = useState(false);
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
      className={`flex flex-col items-center justify-center border-2 border-dashed rounded-lg cursor-pointer text-sm ${small ? "py-5" : "py-10"} ${over ? "border-amber-400 bg-amber-400/5" : "border-white/15 hover:border-white/30"}`}
    >
      <input type="file" accept={accept} className="hidden" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
      {file ? (
        <span>
          <span className="text-amber-300">{file.name}</span> <span className="text-white/40">({(file.size / 1e6).toFixed(1)} MB)</span>
          <button type="button" className="ml-3 text-white/40 hover:text-white" onClick={(e) => { e.preventDefault(); onFile(null); }}>quitar</button>
        </span>
      ) : (
        <span className="text-white/50">{label} o haz clic</span>
      )}
    </label>
  );
}

/** Optional narration text: pasted or read from a .txt/.md. Its words replace Whisper's in the subtitles. */
function ScriptInput({ value, onChange, msg, setMsg }: { value: string; onChange: (v: string) => void; msg: string; setMsg: (m: string) => void }) {
  const words = value.trim() ? value.trim().split(/\s+/).length : 0;
  const load = async (f: File) => {
    setMsg("");
    if (!/\.(txt|md|markdown|text)$/i.test(f.name) && !f.type.startsWith("text/")) return setMsg("Usa un archivo de texto (.txt o .md).");
    if (f.size > 2_000_000) return setMsg("El archivo es demasiado grande.");
    onChange((await f.text()).replace(/\r/g, ""));
    setMsg(`Cargado «${f.name}».`);
  };
  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        const f = e.dataTransfer.files[0];
        if (f) {
          e.preventDefault();
          void load(f);
        }
      }}
    >
      <div className="flex items-baseline justify-between gap-3">
        <label className="label">Texto de la narración (opcional)</label>
        <label className="text-xs text-amber-300 hover:text-amber-200 cursor-pointer whitespace-nowrap">
          o sube un .txt / .md
          <input type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" className="hidden" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
        </label>
      </div>
      <textarea
        className="input min-h-28 text-sm leading-snug"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Pega aquí el guion que leíste en el audio…"
      />
      <p className="text-[11px] text-white/40 mt-1">
        {words > 0 ? `${words} palabras · ` : ""}
        Corrige los subtítulos y los textos destacados: los tiempos los pone el audio y las palabras, tu texto (nombres, cifras, tildes y
        puntuación).{msg ? ` ${msg}` : ""}
      </p>
    </div>
  );
}
