/**
 * Domains whose images are almost always under paid licenses (stock agencies, news photo
 * agencies). Results hosted there are skipped, and importing from them by URL is refused.
 * Pure module (no server-only) so the client can show the defaults.
 */
export const DEFAULT_BLOCKED_DOMAINS = [
  "gettyimages.com",
  "gettyimages.es",
  "gettyimages.co.uk",
  "gettyimages.com.mx",
  "media.gettyimages.com",
  "istockphoto.com",
  "shutterstock.com",
  "alamy.com",
  "alamy.es",
  "stock.adobe.com",
  "ftcdn.net",
  "dreamstime.com",
  "123rf.com",
  "depositphotos.com",
  "bigstockphoto.com",
  "agefotostock.com",
  "granger.com",
  "apimages.com",
  "pictures.reuters.com",
  "reutersconnect.com",
  "eyeem.com",
  "superstock.com",
  "masterfile.com",
  "photos.com",
  "canstockphoto.com",
  "featurepics.com",
  "efe.com",
  "europapress.es",
  "afp.com",
];

/** Normalize one entry the user typed: "https://www.Getty.com/x" -> "getty.com". */
export function normalizeDomain(raw: string): string | null {
  let s = raw.trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^[a-z]+:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "").replace(/^www\./, "").replace(/^\*\./, "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) ? s : null;
}

/** True if host is one of the domains or a subdomain of one. */
export function isBlockedHost(host: string, domains: string[]): string | null {
  const h = host.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  for (const d of domains) if (h === d || h.endsWith("." + d)) return d;
  return null;
}

export function isBlockedUrl(url: string | undefined, domains: string[]): string | null {
  if (!url) return null;
  try {
    return isBlockedHost(new URL(url).hostname, domains);
  } catch {
    return null;
  }
}
