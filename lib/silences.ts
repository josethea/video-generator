import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { bin, run } from "./run";
import type { Silence } from "./types";
export { snapWordsToSilences, silenceBetween } from "./silence-math";

/**
 * Where the narrator is silent. Whisper's word times are glued to each other (no gaps), so scene
 * cuts can't come from them: they come from the audio itself.
 *
 * - Silero VAD (whisper.cpp's `whisper-vad-speech-segments`, models/ggml-silero-v5.1.2.bin): a small
 *   model made to tell speech from non-speech, robust to breaths and background noise.
 * - ffmpeg silencedetect: plain energy, catches the short pauses the VAD merges into speech.
 * The union of both is kept (pauses ≥ MIN_SILENCE s).
 */

export const MIN_SILENCE = 0.2;

export function vadModelPath() {
  return path.resolve(process.env.VAD_MODEL_PATH || path.join(process.cwd(), "models", "ggml-silero-v5.1.2.bin"));
}

function vadBin() {
  return process.env.WHISPER_VAD_CLI || "whisper-vad-speech-segments";
}

/** Speech segments from Silero VAD → the gaps between them. null if the model or tool is missing. */
async function vadSilences(audio: string, duration: number, signal?: AbortSignal): Promise<Silence[] | null> {
  const model = vadModelPath();
  if (!(await fs.access(model).then(() => true, () => false))) return null;
  const r = await run(
    vadBin(),
    ["-vm", model, "-f", audio, "--vad-min-silence-duration-ms", "150", "--vad-min-speech-duration-ms", "100", "--vad-speech-pad-ms", "30"],
    { timeoutMs: 20 * 60 * 1000, signal },
  ).catch(() => null);
  if (!r || r.code !== 0) return null;
  // "Speech segment 3: start = 253.00, end = 425.00" (centiseconds)
  const speech = [...r.stdout.matchAll(/Speech segment \d+: start = ([\d.]+), end = ([\d.]+)/g)].map((m) => ({
    start: Number(m[1]) / 100,
    end: Number(m[2]) / 100,
  }));
  if (!speech.length) return null;
  const out: Silence[] = [];
  let t = 0;
  for (const s of speech) {
    if (s.start - t >= MIN_SILENCE) out.push({ start: t, end: s.start });
    t = Math.max(t, s.end);
  }
  if (duration - t >= MIN_SILENCE) out.push({ start: t, end: duration });
  return out;
}

/** ffmpeg silencedetect (−35 dB, ≥ MIN_SILENCE s). */
async function energySilences(audio: string, duration: number, signal?: AbortSignal): Promise<Silence[]> {
  const r = await run(bin("ffmpeg"), ["-hide_banner", "-i", audio, "-af", `silencedetect=noise=-35dB:d=${MIN_SILENCE}`, "-f", "null", "-"], {
    timeoutMs: 20 * 60 * 1000,
    signal,
  });
  const out: Silence[] = [];
  let start: number | null = null;
  for (const line of r.stderr.split("\n")) {
    const s = /silence_start: (-?[\d.]+)/.exec(line);
    if (s) start = Math.max(0, Number(s[1]));
    const e = /silence_end: ([\d.]+)/.exec(line);
    if (e && start != null) {
      out.push({ start, end: Number(e[1]) });
      start = null;
    }
  }
  if (start != null && duration - start >= MIN_SILENCE) out.push({ start, end: duration });
  return out;
}

/** Union of overlapping intervals, sorted. */
export function mergeSilences(lists: Silence[][]): Silence[] {
  const all = lists.flat().filter((s) => s.end - s.start >= MIN_SILENCE / 2).sort((a, b) => a.start - b.start);
  const out: Silence[] = [];
  for (const s of all) {
    const last = out[out.length - 1];
    if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
    else out.push({ ...s });
  }
  return out.map((s) => ({ start: round(s.start), end: round(s.end) }));
}

const round = (n: number) => Math.round(n * 1000) / 1000;

export async function detectSilences(
  audio: string,
  duration: number,
  signal?: AbortSignal,
): Promise<{ silences: Silence[]; method: "vad+energy" | "energy" }> {
  const [vad, energy] = await Promise.all([vadSilences(audio, duration, signal), energySilences(audio, duration, signal)]);
  return { silences: mergeSilences(vad ? [vad, energy] : [energy]), method: vad ? "vad+energy" : "energy" };
}
