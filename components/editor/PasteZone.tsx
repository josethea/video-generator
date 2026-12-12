"use client";

import { useState } from "react";

/**
 * A visible box to paste an image into the scene: click it and press ⌘V, or use the button that
 * reads the clipboard. Accepts an image file (Chrome's «Copiar imagen»), HTML with an <img>
 * (copying from a page), or a URL / data: URL as text.
 */
export function PasteZone({
  busy,
  onFile,
  onUrl,
  accent = false,
}: {
  busy: boolean;
  onFile: (f: File) => void;
  onUrl: (url: string) => void;
  /** Stronger styling (used inside the "pending Google" callout). */
  accent?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const [hint, setHint] = useState("");

  const fromHtml = (html: string) => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const src = doc.querySelector("img")?.getAttribute("src");
    return src && /^(https?:|data:image\/)/i.test(src) ? src : null;
  };

  /** Returns true if something usable was found. */
  const handle = (files: File[], html: string, text: string) => {
    const file = files.find((f) => f.type.startsWith("image/") || f.type.startsWith("video/"));
    if (file) return onFile(file), true;
    const src = html ? fromHtml(html) : null;
    if (src) return onUrl(src), true;
    const t = text.trim();
    if (/^(https?:\/\/|data:image\/)/i.test(t)) return onUrl(t), true;
    return false;
  };

  const onPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    e.stopPropagation(); // the editor's global ⌘V listener must not import it twice
    setHint("");
    const ok = handle([...e.clipboardData.files], e.clipboardData.getData("text/html"), e.clipboardData.getData("text/plain"));
    if (!ok) setHint("El portapapeles no tiene una imagen ni una dirección de imagen.");
  };

  const readClipboard = async () => {
    setHint("");
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      let html = "";
      let text = "";
      for (const it of items) {
        const img = it.types.find((t) => t.startsWith("image/"));
        if (img) files.push(new File([await it.getType(img)], `pegada.${img.split("/")[1] || "png"}`, { type: img }));
        if (it.types.includes("text/html")) html = await (await it.getType("text/html")).text();
        if (it.types.includes("text/plain")) text = await (await it.getType("text/plain")).text();
      }
      if (!handle(files, html, text)) setHint("El portapapeles no tiene una imagen ni una dirección de imagen.");
    } catch {
      setHint("El navegador no dejó leer el portapapeles: haz clic en el recuadro y pulsa ⌘V.");
    }
  };

  return (
    <div>
      <div
        tabIndex={0}
        role="textbox"
        aria-label="Pega aquí una imagen"
        onPaste={onPaste}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className={`rounded-md border-2 border-dashed px-3 py-3 text-center text-xs outline-none cursor-text transition-colors ${
          focused
            ? "border-amber-400 bg-amber-400/10 text-amber-200"
            : accent
              ? "border-violet-400/60 bg-violet-500/10 text-violet-200 hover:border-violet-300"
              : "border-white/20 text-white/50 hover:border-white/40"
        }`}
      >
        {busy ? "Importando…" : focused ? "Ahora pulsa ⌘V (Ctrl+V)" : "📋 Haz clic aquí y pega la imagen (⌘V)"}
      </div>
      <button type="button" className="btn w-full mt-1.5 py-1 text-xs" disabled={busy} onClick={readClipboard}>
        Pegar del portapapeles
      </button>
      {hint && <p className="text-[11px] text-amber-300 mt-1">{hint}</p>}
    </div>
  );
}
