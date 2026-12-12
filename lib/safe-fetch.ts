import "server-only";
import dns from "node:dns/promises";
import net from "node:net";
import type { AssetType } from "./types";
import { isBlockedHost } from "./blocked-domains";

/**
 * Download media from an arbitrary public URL safely: http(s) only, never private/local
 * addresses (checked on every redirect hop), 20 s timeout, 40 MB cap, type sniffed from bytes.
 * Domains in `blockedDomains` (copyrighted stock/news agencies) are refused.
 */

export const MAX_BYTES = 40 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 20_000;

// Never let the server fetch the local network on behalf of a pasted URL (SSRF).
const blocked = new net.BlockList();
for (const [ip, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  blocked.addSubnet(ip, bits, "ipv4");
for (const [ip, bits] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const)
  blocked.addSubnet(ip, bits, "ipv6");

export function isPrivate(ip: string) {
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return blocked.check(mapped[1], "ipv4");
  return blocked.check(ip, net.isIPv6(ip) ? "ipv6" : "ipv4");
}

export async function assertPublicUrl(u: URL) {
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Solo se permiten URLs http(s).");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivate(a.address))) {
    throw new Error("Esa dirección apunta a una red privada y no se puede importar.");
  }
}

export const EXT: Record<string, { ext: string; type: AssetType }> = {
  "image/jpeg": { ext: ".jpg", type: "image" },
  "image/png": { ext: ".png", type: "image" },
  "image/webp": { ext: ".webp", type: "image" },
  "image/gif": { ext: ".gif", type: "image" },
  "image/avif": { ext: ".avif", type: "image" },
  "video/mp4": { ext: ".mp4", type: "video" },
  "video/webm": { ext: ".webm", type: "video" },
};

export function sniff(buf: Buffer): string | null {
  if (buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
  if (buf.subarray(0, 4).toString("hex") === "89504e47") return "image/png";
  if (buf.subarray(0, 3).toString() === "GIF") return "image/gif";
  if (buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (buf.subarray(4, 8).toString() === "ftyp") return buf.subarray(8, 12).toString().startsWith("avi") ? "image/avif" : "video/mp4";
  return null;
}

export async function fetchMedia(start: string, blockedDomains: string[] = []): Promise<{ buf: Buffer; mime: string; finalUrl: string }> {
  let url = new URL(start);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicUrl(url);
    const hit = isBlockedHost(url.hostname, blockedDomains);
    if (hit) throw new BlockedDomainError(hit);
    const r = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": "Mozilla/5.0 (Macintosh) mytake-ai/1.0", Accept: "image/*,video/mp4,*/*;q=0.5" },
    });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      url = new URL(r.headers.get("location")!, url);
      continue;
    }
    if (r.status === 401 || r.status === 403 || r.status === 400) {
      throw new Error(
        `Ese sitio no permite descargas automáticas (respondió ${r.status}). Descarga la imagen y arrástrala a la vista previa.`,
      );
    }
    if (!r.ok || !r.body) throw new Error(`El sitio respondió ${r.status}.`);
    const declared = Number(r.headers.get("content-length") || 0);
    if (declared > MAX_BYTES) throw new Error("El archivo pesa más de 40 MB.");
    const chunks: Buffer[] = [];
    let total = 0;
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BYTES) {
        await reader.cancel();
        throw new Error("El archivo pesa más de 40 MB.");
      }
      chunks.push(Buffer.from(value));
    }
    const buf = Buffer.concat(chunks);
    const header = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const mime = EXT[header] ? header : sniff(buf);
    if (!mime) {
      throw new Error(
        header.startsWith("text/html")
          ? "Esa URL es una página, no una imagen. En Google Imágenes abre la imagen y usa «Copiar dirección de imagen»."
          : `Tipo de archivo no soportado (${header || "desconocido"}).`,
      );
    }
    return { buf, mime, finalUrl: url.toString() };
  }
  throw new Error("Demasiadas redirecciones.");
}


/** The image is hosted on a domain of the blocked list (likely copyrighted). */
export class BlockedDomainError extends Error {
  constructor(public domain: string) {
    super(`Imagen de ${domain}: es un banco de imágenes con derechos y está en tu lista de dominios bloqueados.`);
    this.name = "BlockedDomainError";
  }
}
