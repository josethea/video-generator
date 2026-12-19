"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PaletteSwatches } from "@/components/channels/CategoryCard";
import { ProjectCard, deleteProjectRequest, fmtBytes, isCreating, isRendering, isWorking, type ProjectItem } from "@/components/channels/ProjectCard";
import { CHANNEL_CATEGORIES } from "@/lib/channel-presets";
import type { Channel } from "@/lib/types";

type Health = Record<"ffmpeg" | "whisper" | "model" | "vad" | "claude" | "codex" | "pexels" | "pixabay", boolean>;
type ChannelItem = Channel & { videoCount: number };
/** "all", "none" (sin canal) or a channel id. */
type Filter = string;

export default function Home() {
  const [items, setItems] = useState<ProjectItem[] | null>(null);
  const [channels, setChannels] = useState<ChannelItem[] | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  const [created, setCreated] = useState<string | null>(null);
  const [finished, setFinished] = useState<{ id: string; text: string }[]>([]);
  const prev = useRef<Map<string, ProjectItem> | null>(null);
  const router = useRouter();

  // "Crear video" lands here with ?creado=<id>: show the notice once and clean the URL.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("creado");
    if (id) {
      setCreated(id);
      router.replace("/");
    }
  }, [router]);

  // Poll the list: every 2 s while something runs in the background, else every 10 s.
  useEffect(() => {
    let stop = false;
    let t: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const d = (await (await fetch("/api/projects", { cache: "no-store" })).json()) as ProjectItem[];
        if (stop) return;
        // Tell the user when something finished between two polls.
        const before = prev.current;
        if (before) {
          const done: { id: string; text: string }[] = [];
          for (const p of d) {
            const o = before.get(p.id);
            if (!o) continue;
            if (isCreating(o) && p.status === "ready") {
              const todo = [
                p.pendingGoogle ? `${p.pendingGoogle} con imagen de Google pendiente` : "",
                p.missingMedia ? `${p.missingMedia} sin medio` : "",
              ].filter(Boolean);
              done.push({ id: p.id, text: `«${p.name}» está listo para editar.${todo.length ? ` Faltan escenas: ${todo.join(" y ")}.` : ""}` });
            }
            if (isCreating(o) && p.status === "error") done.push({ id: p.id, text: `«${p.name}» falló al crearse.` });
            if (isRendering(o) && p.render?.status === "done") done.push({ id: p.id, text: `El MP4 de «${p.name}» está listo.` });
            if (isRendering(o) && p.render?.status === "error") done.push({ id: p.id, text: `El render de «${p.name}» falló.` });
          }
          if (done.length) setFinished((f) => [...done, ...f].slice(0, 5));
        }
        prev.current = new Map(d.map((p) => [p.id, p]));
        setItems(d);
        t = setTimeout(load, d.some(isWorking) ? 2000 : 10000);
      } catch {
        if (!stop) t = setTimeout(load, 5000);
      }
    };
    load();
    fetch("/api/channels")
      .then((r) => r.json())
      .then((d) => !stop && setChannels(d))
      .catch(() => !stop && setChannels([]));
    fetch("/api/health")
      .then((r) => r.json())
      .then(setHealth);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, []);

  const working = (items ?? []).filter(isWorking);
  // Tab title shows how many videos are being created or rendered.
  useEffect(() => {
    const base = "mytake·ai";
    document.title = working.length ? `(${working.length}) ${base}` : base;
    return () => {
      document.title = base;
    };
  }, [working.length]);
  const createdItem = created ? items?.find((p) => p.id === created) : undefined;

  const byId = new Map((channels ?? []).map((c) => [c.id, c]));
  const counts = new Map<string, number>();
  for (const p of items ?? []) if (p.channelId) counts.set(p.channelId, (counts.get(p.channelId) ?? 0) + 1);
  const orphans = (items ?? []).filter((p) => !p.channelId || !byId.has(p.channelId)).length;
  const chipFor = (p: ProjectItem) => {
    const c = p.channelId ? byId.get(p.channelId) : undefined;
    return c ? { href: `/canales/${c.id}`, label: `${CHANNEL_CATEGORIES[c.category]?.emoji ?? ""} ${c.name}` } : null;
  };
  const visible = (items ?? []).filter((p) => !isWorking(p)).filter((p) =>
    filter === "all" ? true : filter === "none" ? !p.channelId || !byId.has(p.channelId) : p.channelId === filter,
  );

  const remove = async (p: ProjectItem) => {
    const res = await deleteProjectRequest(p, () => setDeleting(p.id));
    setDeleting(null);
    if (!res) return;
    if (!res.ok) return setNotice({ ok: false, text: `No se pudo borrar «${p.name}»: ${res.error}` });
    setItems((x) => x?.filter((i) => i.id !== p.id) ?? null);
    setNotice({ ok: true, text: `«${p.name}» borrado. Liberados ${fmtBytes(res.freed)}.` });
  };

  return (
    <main className="max-w-6xl mx-auto p-6">
      {health && <HealthBar h={health} />}
      {notice && (
        <div className={`panel p-3 mb-4 text-sm flex justify-between ${notice.ok ? "text-emerald-400" : "text-red-400"}`}>
          {notice.text}
          <button onClick={() => setNotice(null)} className="text-white/40 hover:text-white">✕</button>
        </div>
      )}

      {created && (!createdItem || isCreating(createdItem)) && (
        <div className="panel p-3 mb-4 text-sm flex flex-wrap items-center gap-x-4 gap-y-2 border-amber-400/40">
          <span className="text-amber-200">
            «{createdItem?.name ?? "Tu video"}» se está creando en segundo plano. Puedes seguir creando otros videos.
          </span>
          <Link href={`/proyectos/${created}`} className="text-white/60 hover:text-white underline">Ver progreso</Link>
          <Link href="/proyectos/nuevo" className="btn-primary !py-1 text-xs">+ Crear otro video</Link>
          <button onClick={() => setCreated(null)} className="ml-auto text-white/40 hover:text-white">✕</button>
        </div>
      )}
      {finished.map((f) => (
        <div key={f.id + f.text} className="panel p-3 mb-2 text-sm flex items-center gap-3 text-emerald-300">
          {f.text}
          <Link href={`/proyectos/${f.id}`} className="text-white/60 hover:text-white underline">Abrir</Link>
          <button onClick={() => setFinished((x) => x.filter((y) => y !== f))} className="ml-auto text-white/40 hover:text-white">✕</button>
        </div>
      ))}

      {working.length > 0 && (
        <section className="mb-10">
          <h2 className="text-lg font-semibold mb-1 flex items-center gap-2">
            En progreso <span className="text-sm font-normal text-white/40">· {working.length}</span>
          </h2>
          <p className="text-white/50 text-sm mb-3">Se crean y renderizan en segundo plano: puedes cerrar el editor o crear otros videos mientras tanto.</p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
            {working.map((p) => (
              <ProjectCard key={p.id} p={p} channelChip={chipFor(p)} deleting={deleting === p.id} onDelete={remove} />
            ))}
          </div>
        </section>
      )}

      <div className="flex items-end justify-between mb-4">
        <div>
          <h1 className="text-2xl font-semibold">Canales</h1>
          <p className="text-white/50 text-sm">Cada canal guarda su estilo (ritmo, rótulos, letras, paleta…) y lo aplica a todos sus videos.</p>
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3 mb-10">
        {(channels ?? []).map((c) => {
          const cat = CHANNEL_CATEGORIES[c.category];
          const pal = c.preset.look.palette;
          const n = counts.get(c.id) ?? c.videoCount;
          return (
            <Link key={c.id} href={`/canales/${c.id}`} className="panel p-4 hover:border-amber-400/60 min-w-0 flex flex-col gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-3xl leading-none shrink-0">{cat?.emoji ?? "✨"}</span>
                <div className="min-w-0">
                  <div className="font-medium truncate">{c.name}</div>
                  <div className="text-xs text-white/50 truncate">{cat?.label ?? c.category}</div>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs text-white/50 mt-auto">
                <span>{n === 1 ? "1 video" : `${n} videos`}</span>
                <PaletteSwatches colors={[pal.primary, pal.secondary, pal.text, pal.panel]} size="w-3.5 h-3.5" />
              </div>
            </Link>
          );
        })}
        <Link
          href="/canales/nuevo"
          className="rounded-lg border-2 border-dashed border-white/15 hover:border-amber-400 hover:bg-amber-400/5 p-4 grid place-items-center text-center min-h-24"
        >
          <span>
            <span className="block text-2xl text-amber-400">+</span>
            <span className="text-sm font-medium">Nuevo canal</span>
            <span className="block text-xs text-white/45">La IA sugiere el tipo y su estilo</span>
          </span>
        </Link>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h2 className="text-2xl font-semibold">Tus videos</h2>
          <p className="text-white/50 text-sm">Sube tu narración y mytake arma el video: escenas, stock, subtítulos y música.</p>
        </div>
        {items && items.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-xs">
            <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>Todos · {items.length}</FilterChip>
            {(channels ?? []).filter((c) => counts.get(c.id)).map((c) => (
              <FilterChip key={c.id} active={filter === c.id} onClick={() => setFilter(c.id)}>
                {CHANNEL_CATEGORIES[c.category]?.emoji} {c.name} · {counts.get(c.id)}
              </FilterChip>
            ))}
            <FilterChip active={filter === "none"} onClick={() => setFilter("none")}>Sin canal · {orphans}</FilterChip>
          </div>
        )}
      </div>

      {items === null ? (
        <p className="text-white/40">Cargando…</p>
      ) : items.length === 0 ? (
        <div className="panel p-10 text-center">
          <p className="text-white/60 mb-4">Aún no hay proyectos.</p>
          <Link href="/proyectos/nuevo" className="btn-primary">Crear el primero</Link>
        </div>
      ) : visible.length === 0 ? (
        <p className="text-white/40 text-sm">{working.length && filter === "all" ? "Tus videos aparecerán aquí cuando terminen." : "No hay videos en este filtro."}</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
          {visible.map((p) => (
            <ProjectCard key={p.id} p={p} channelChip={chipFor(p)} deleting={deleting === p.id} onDelete={remove} />
          ))}
        </div>
      )}
    </main>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full border px-2.5 py-1 max-w-56 truncate ${active ? "border-amber-400 bg-amber-400/10 text-amber-200" : "border-white/15 text-white/60 hover:border-white/30"}`}
    >
      {children}
    </button>
  );
}

function HealthBar({ h }: { h: Health }) {
  const items: [string, boolean, string][] = [
    ["ffmpeg", h.ffmpeg, "brew install ffmpeg"],
    ["Whisper", h.whisper && h.model, "brew install whisper-cpp + modelo en models/"],
    ["Silencios (VAD)", h.vad, "opcional: descarga models/ggml-silero-v5.1.2.bin (ver README); sin él se usa ffmpeg"],
    ["Claude CLI", h.claude, "instala Claude Code y haz login"],
    ["Codex CLI", h.codex, "opcional"],
    ["Pexels", h.pexels, "PEXELS_API_KEY en .env.local"],
    ["Pixabay", h.pixabay, "PIXABAY_API_KEY en .env.local"],
  ];
  if (items.every((i) => i[1])) return null;
  return (
    <div className="panel p-3 mb-6 flex flex-wrap gap-x-5 gap-y-1 text-xs">
      {items.map(([name, ok, hint]) => (
        <span key={name} title={ok ? "" : hint} className={ok ? "text-emerald-400" : "text-amber-300"}>
          {ok ? "✓" : "!"} {name}
          {!ok && <span className="text-white/40"> — {hint}</span>}
        </span>
      ))}
    </div>
  );
}
