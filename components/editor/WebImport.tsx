"use client";

import { useState, type ReactNode } from "react";

/**
 * Bring an image from Google Images (or any site) into the scene.
 * Google has no public image-search API for new users, so the search happens in the browser
 * and the user pastes the image URL / drags the image / presses Cmd+V here.
 */
export function WebImport({
  keywords,
  busy,
  onImportUrl,
  children,
}: {
  keywords: string;
  busy: boolean;
  onImportUrl: (url: string) => void;
  /** Extra controls (the paste box) shown under the Google button. */
  children?: ReactNode;
}) {
  const [url, setUrl] = useState("");
  const googleUrl = `https://www.google.com/search?tbm=isch&tbs=il:cl&q=${encodeURIComponent(keywords)}`;

  return (
    <section>
      <label className="label">Desde Google Imágenes / la web</label>
      <a href={googleUrl} target="_blank" rel="noreferrer" className="btn w-full mb-2" title={`Buscar «${keywords}» en Google Imágenes`}>
        Abrir Google Imágenes ↗
      </a>
      {children && <div className="mb-2">{children}</div>}
      <div className="flex gap-1.5">
        <input
          className="input"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && url.trim() && onImportUrl(url.trim())}
          placeholder="Pega la dirección de la imagen"
        />
        <button className="btn" disabled={busy || !url.trim()} onClick={() => onImportUrl(url.trim())}>
          {busy ? "…" : "Importar"}
        </button>
      </div>
      <p className="text-[11px] text-white/40 mt-1.5 leading-snug">
        En Google: clic derecho sobre la imagen → «Copiar imagen» y pégala en el recuadro, o «Copiar dirección de imagen»
        y pégala en el campo. También puedes arrastrarla sobre la vista previa. El enlace abre Google con el filtro de licencias Creative
        Commons; aun así, comprueba la licencia en la página de origen.
      </p>
    </section>
  );
}
