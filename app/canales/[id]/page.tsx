"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandPanel } from "@/components/editor/BrandPanel";
import { PaletteSwatches } from "@/components/channels/CategoryCard";
import { PresetEditor } from "@/components/channels/PresetEditor";
import { ProjectCard, deleteProjectRequest, fmtBytes, type ProjectItem } from "@/components/channels/ProjectCard";
import { CATEGORY_IDS, CHANNEL_CATEGORIES } from "@/lib/channel-presets";
import { DENSITY_LABELS, TEMPLATE_LABELS, type Channel, type ChannelCategory } from "@/lib/types";

const SUB_LABELS: Record<string, string> = { karaoke: "Karaoke", word: "Palabra a palabra", block: "Clásico", none: "Sin subtítulos" };

export default function ChannelPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [channel, setChannel] = useState<Channel | null>(null);
  const [missing, setMissing] = useState(false);
  const [items, setItems] = useState<ProjectItem[] | null>(null);
  const [draft, setDraft] = useState<Channel | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/channels/${id}`).then(async (r) => {
      if (!r.ok) return setMissing(true);
      setChannel(await r.json());
    });
    let stop = false;
    const load = () =>
      fetch("/api/projects")
        .then((r) => r.json())
        .then((d: ProjectItem[]) => !stop && setItems(d.filter((p) => p.channelId === id)));
    load();
    const t = setInterval(load, 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [id]);

  if (missing)
    return (
      <main className="max-w-xl mx-auto p-10 text-center">
        <p className="text-white/60 mb-4">Este canal no existe o fue borrado.</p>
        <Link href="/" className="btn">
          ← Volver al inicio
        </Link>
      </main>
    );
  if (!channel) return <main className="p-10 text-white/40">Cargando…</main>;

  const cat = CHANNEL_CATEGORIES[channel.category];
  const p = channel.preset;

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    const r = await fetch(`/api/channels/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: draft.name, description: draft.description, category: draft.category, preset: draft.preset, brand: draft.brand }),
    });
    const d = await r.json();
    setSaving(false);
    if (!r.ok) return setNotice({ ok: false, text: d.error || "No se pudo guardar." });
    setChannel(d);
    setDraft(null);
    setNotice({ ok: true, text: "Canal guardado. Los videos nuevos usarán este preset; los ya creados conservan el suyo." });
  };

  const removeChannel = async () => {
    const n = items?.length ?? 0;
    if (!confirm(`¿Borrar el canal «${channel.name}»?\n\n${n ? `Sus ${n} video(s) NO se borran: quedarán como «sin canal».` : "No tiene videos."}`)) return;
    const r = await fetch(`/api/channels/${id}`, { method: "DELETE" });
    if (!r.ok) return setNotice({ ok: false, text: "No se pudo borrar el canal." });
    router.push("/");
  };

  const removeVideo = async (v: ProjectItem) => {
    const res = await deleteProjectRequest(v, () => setDeleting(v.id));
    setDeleting(null);
    if (!res) return;
    if (!res.ok) return setNotice({ ok: false, text: `No se pudo borrar «${v.name}»: ${res.error}` });
    setItems((x) => x?.filter((i) => i.id !== v.id) ?? null);
    setNotice({ ok: true, text: `«${v.name}» borrado. Liberados ${fmtBytes(res.freed)}.` });
  };

  // ---------- edit mode ----------
  if (draft) {
    return (
      <main className="max-w-5xl mx-auto p-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <button className="text-sm text-white/50 hover:text-white" onClick={() => setDraft(null)}>
              ← Volver al canal
            </button>
            <h1 className="text-2xl font-semibold mt-1 truncate">Editar canal</h1>
          </div>
          <div className="flex gap-2">
            <button className="btn" onClick={() => setDraft(null)}>
              Cancelar
            </button>
            <button className="btn-primary px-5" onClick={save} disabled={saving || !draft.name.trim()}>
              {saving ? "Guardando…" : "Guardar cambios"}
            </button>
          </div>
        </div>
        {notice && !notice.ok && <p className="text-red-400 text-sm">{notice.text}</p>}
        <section className="panel p-4 grid sm:grid-cols-3 gap-3">
          <div>
            <label className="label">Nombre</label>
            <input className="input" value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </div>
          <div>
            <label className="label">De qué trata</label>
            <input className="input" value={draft.description} maxLength={1000} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          </div>
          <div>
            <label className="label">Tipo</label>
            <select className="input" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as ChannelCategory })}>
              {CATEGORY_IDS.map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_CATEGORIES[c].emoji} {CHANNEL_CATEGORIES[c].label}
                </option>
              ))}
            </select>
          </div>
        </section>
        <PresetEditor value={draft.preset} onChange={(preset) => setDraft({ ...draft, preset })} category={draft.category} />
        <section className="panel p-4 space-y-3">
          <h3 className="font-medium">Marca del canal</h3>
          <div className="max-w-md">
            <BrandPanel standalone value={draft.brand} onChange={(brand) => setDraft({ ...draft, brand })} />
          </div>
        </section>
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={() => setDraft(null)}>
            Cancelar
          </button>
          <button className="btn-primary px-5" onClick={save} disabled={saving || !draft.name.trim()}>
            {saving ? "Guardando…" : "Guardar cambios"}
          </button>
        </div>
      </main>
    );
  }

  // ---------- view ----------
  return (
    <main className="max-w-6xl mx-auto p-6">
      <Link href="/" className="text-sm text-white/50 hover:text-white">
        ← Inicio
      </Link>
      <div className="panel p-5 mt-2 mb-6 flex flex-wrap items-start gap-4">
        <div className="text-5xl leading-none">{cat.emoji}</div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold truncate">{channel.name}</h1>
          <div className="text-sm text-white/50 flex flex-wrap items-center gap-2 mt-0.5">
            <span>{cat.label}</span>
            <span>·</span>
            <PaletteSwatches colors={[p.look.palette.primary, p.look.palette.secondary, p.look.palette.text, p.look.palette.panel]} />
          </div>
          {channel.description && <p className="text-sm text-white/70 mt-2">{channel.description}</p>}
          <div className="flex flex-wrap gap-1.5 mt-3 text-xs">
            <Tag>Plantilla: {TEMPLATE_LABELS[p.look.template]}</Tag>
            <Tag>Rótulos: {DENSITY_LABELS[p.highlights.density]}</Tag>
            <Tag>Letras: {p.subtitles.preset === "none" ? "sin subtítulos" : `${SUB_LABELS[p.subtitles.preset]} · ${p.subtitles.fontFamily}`}</Tag>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <Link href={`/proyectos/nuevo?canal=${channel.id}`} className="btn-primary">
            + Nuevo video
          </Link>
          <button className="btn" onClick={() => setDraft(structuredClone(channel))}>
            Editar canal
          </button>
          <button className="btn hover:text-red-400" onClick={removeChannel}>
            Borrar canal
          </button>
        </div>
      </div>

      {notice && (
        <div className={`panel p-3 mb-4 text-sm flex justify-between gap-3 ${notice.ok ? "text-emerald-400" : "text-red-400"}`}>
          {notice.text}
          <button onClick={() => setNotice(null)} className="text-white/40 hover:text-white">
            ✕
          </button>
        </div>
      )}

      <h2 className="text-lg font-semibold mb-3">Videos del canal</h2>
      {items === null ? (
        <p className="text-white/40">Cargando…</p>
      ) : items.length === 0 ? (
        <div className="panel p-10 text-center">
          <p className="text-white/60 mb-4">Este canal aún no tiene videos.</p>
          <Link href={`/proyectos/nuevo?canal=${channel.id}`} className="btn-primary">
            Crear el primero
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
          {items.map((v) => (
            <ProjectCard key={v.id} p={v} deleting={deleting === v.id} onDelete={removeVideo} />
          ))}
        </div>
      )}
    </main>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-white/70">{children}</span>;
}
