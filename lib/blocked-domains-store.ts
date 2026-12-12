import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "./store";
import { DEFAULT_BLOCKED_DOMAINS, normalizeDomain } from "./blocked-domains";

const FILE = path.join(DATA_DIR, "blocked-domains.json");

/** Domains the user added on top of the defaults, and defaults they chose to allow. */
export type BlockedConfig = { extra: string[]; allowed: string[] };

export async function readBlockedConfig(): Promise<BlockedConfig> {
  try {
    const d = JSON.parse(await fs.readFile(FILE, "utf8")) as Partial<BlockedConfig>;
    return { extra: Array.isArray(d.extra) ? d.extra : [], allowed: Array.isArray(d.allowed) ? d.allowed : [] };
  } catch {
    return { extra: [], allowed: [] };
  }
}

export async function saveBlockedConfig(cfg: BlockedConfig): Promise<BlockedConfig> {
  const clean = (l: unknown) =>
    [...new Set((Array.isArray(l) ? l : []).map((x) => normalizeDomain(String(x))).filter((x): x is string => !!x))].slice(0, 500);
  const out = { extra: clean(cfg.extra), allowed: clean(cfg.allowed).filter((d) => DEFAULT_BLOCKED_DOMAINS.includes(d)) };
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(FILE + ".tmp", JSON.stringify(out, null, 2));
  await fs.rename(FILE + ".tmp", FILE);
  return out;
}

/** Effective list: defaults minus the ones the user allowed, plus the user's own. */
export async function blockedDomains(): Promise<string[]> {
  const cfg = await readBlockedConfig();
  return [...new Set([...DEFAULT_BLOCKED_DOMAINS.filter((d) => !cfg.allowed.includes(d)), ...cfg.extra])];
}
