import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { bin, run } from "./run";
import { vadModelPath } from "./silences";
import type { Word } from "./types";

export function whisperModelPath() {
  return path.resolve(process.env.WHISPER_MODEL_PATH || path.join(process.cwd(), "models", "ggml-medium.bin"));
}

export async function probeDuration(file: string): Promise<number> {
  const r = await run(bin("ffprobe"), [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    file,
  ]);
  const d = parseFloat(r.stdout.trim());
  if (!isFinite(d)) throw new Error(`ffprobe could not read the duration: ${r.stderr.slice(-400)}`);
  return d;
}

type WhisperJson = {
  transcription: { offsets: { from: number; to: number }; text: string }[];
};

/**
 * Transcribe with whisper.cpp. `-ml 1 -sow` makes every segment one word,
 * which gives us word-level timestamps without token merging.
 */
/** The 16 kHz mono WAV transcribe() makes (kept with keepWav, e.g. for the silence detection). */
export const wavPath = (workDir: string) => path.join(workDir, "narration.16k.wav");

export async function transcribe(audioFile: string, workDir: string, language: string, signal?: AbortSignal, keepWav = false): Promise<Word[]> {
  const wav = wavPath(workDir);
  const conv = await run(bin("ffmpeg"), ["-y", "-i", audioFile, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav], { signal });
  if (conv.code !== 0) throw new Error(`ffmpeg failed: ${conv.stderr.slice(-500)}`);

  const model = whisperModelPath();
  await fs.access(model).catch(() => {
    throw new Error(`Whisper model not found at ${model}. Set WHISPER_MODEL_PATH.`);
  });

  const outBase = path.join(workDir, "transcript");
  const args = ["-m", model, "-f", wav, "-l", language || "auto", "-ml", "1", "-sow", "-oj", "-of", outBase, "-np"];
  // Silero VAD inside Whisper: it transcribes only the stretches with voice, so word times no longer
  // spill over the pauses (measured: same text, same speed, words up to 0.6 s better placed).
  const vad = vadModelPath();
  if (await fs.access(vad).then(() => true, () => false)) args.push("--vad", "-vm", vad);
  const r = await run(bin("whisper"), args, { timeoutMs: 60 * 60 * 1000, signal });
  if (r.code !== 0) throw new Error(`whisper-cli failed: ${r.stderr.slice(-800)}`);

  const json = JSON.parse(await fs.readFile(`${outBase}.json`, "utf8")) as WhisperJson;
  const words: Word[] = [];
  for (const seg of json.transcription) {
    const text = seg.text.trim();
    if (!text || /^\[.*\]$/.test(text)) continue;
    const start = seg.offsets.from / 1000;
    const end = Math.max(seg.offsets.to / 1000, start + 0.05);
    // Punctuation-only segments get glued to the previous word.
    if (/^[\p{P}]+$/u.test(text) && words.length) {
      words[words.length - 1].text += text;
      words[words.length - 1].end = Math.max(words[words.length - 1].end, end);
      continue;
    }
    words.push({ text, start, end });
  }
  if (!keepWav) await fs.rm(wav, { force: true });
  return words;
}
