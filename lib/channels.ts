import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { DATA_DIR, listProjects, updateProject, withLock, ProjectGoneError } from "./store";
import { isCategory, parseChannelPreset, presetFor } from "./channel-presets";
import { DEFAULT_BRAND, FONTS, type Brand, type Channel, type FontName } from "./types";

export const CHANNELS_DIR = path.join(DATA_DIR, "channels");
const ID_RE = /^c_[a-z0-9]{6,12}$/;

export function isChannelId(id: unknown): id is string {
  return typeof id === "string" && ID_RE.test(id);
}

function channelFile(id: string) {
  if (!isChannelId(id)) throw new Error("invalid channel id");
  return path.join(CHANNELS_DIR, `${id}.json`);
}

export function newChannelId() {
  const abc = "abcdefghijklmnopqrstuvwxyz0123456789";
  let s = "";
  for (let i = 0; i < 8; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return `c_${s}`;
}

export async function readChannel(id: string): Promise<Channel | null> {
  if (!isChannelId(id)) return null;
  try {
    const c = JSON.parse(await fs.readFile(channelFile(id), "utf8")) as Channel;
    // Normalize in case the file was written by an older version.
    const category = isCategory(c.category) ? c.category : "otro";
    return {
      ...c,
      category,
      preset: parseChannelPreset(c.preset, presetFor(category)),
      brand: { ...DEFAULT_BRAND, ...(c.brand ?? {}) },
    };
  } catch {
    return null;
  }
}

export async function listChannels(): Promise<Channel[]> {
  await fs.mkdir(CHANNELS_DIR, { recursive: true });
  const files = (await fs.readdir(CHANNELS_DIR)).filter((f) => f.endsWith(".json"));
  const all = await Promise.all(files.map((f) => readChannel(f.slice(0, -5))));
  return all.filter((c): c is Channel => !!c).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function saveChannel(c: Channel) {
  return withLock(`channel:${c.id}`, async () => {
    await fs.mkdir(CHANNELS_DIR, { recursive: true });
    c.updatedAt = new Date().toISOString();
    const file = channelFile(c.id);
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(c, null, 2));
    await fs.rename(tmp, file);
    return c;
  });
}

/** Delete the channel. Its videos are kept and become "sin canal". Returns how many were detached. */
export async function deleteChannel(id: string): Promise<number> {
  const file = channelFile(id);
  await withLock(`channel:${id}`, () => fs.rm(file, { force: true }));
  const projects = (await listProjects()).filter((p) => p.channelId === id);
  let n = 0;
  for (const p of projects) {
    try {
      await updateProject(p.id, (x) => {
        delete x.channelId;
      });
      n++;
    } catch (e) {
      if (!(e instanceof ProjectGoneError)) throw e;
    }
  }
  return n;
}

const LOGO_POS: Brand["logoPosition"][] = ["top-left", "top-right", "bottom-left", "bottom-right"];

/** Validate a brand coming from the client. Logos must be files we serve (/api/files/...). */
export function parseBrand(raw: unknown, fb: Brand): Brand {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = (v: unknown, min: number, max: number, d: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;
  const logo = typeof b.logo === "string" && b.logo.startsWith("/api/files/") ? b.logo : b.logo === undefined || b.logo === null ? undefined : fb.logo;
  return {
    logo,
    logoPosition: LOGO_POS.includes(b.logoPosition as Brand["logoPosition"]) ? (b.logoPosition as Brand["logoPosition"]) : fb.logoPosition,
    logoSize: n(b.logoSize, 20, 800, fb.logoSize),
    logoOpacity: n(b.logoOpacity, 0, 1, fb.logoOpacity),
    accentColor: typeof b.accentColor === "string" && /^#[0-9a-fA-F]{3,8}$/.test(b.accentColor) ? b.accentColor : fb.accentColor,
    fontFamily: FONTS.includes(b.fontFamily as FontName) ? (b.fontFamily as FontName) : fb.fontFamily,
  };
}
