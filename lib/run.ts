import "server-only";
import { spawn } from "node:child_process";

export type RunResult = { code: number; stdout: string; stderr: string };

/** Run a command without a shell. Rejects on spawn errors and timeouts, resolves with the exit code. */
export function run(
  cmd: string,
  args: string[],
  opts: { cwd?: string; timeoutMs?: number; input?: string; env?: NodeJS.ProcessEnv; signal?: AbortSignal } = {},
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) return reject(new AbortError());
    const child = spawn(cmd, args, {
      cwd: opts.cwd,
      env: opts.env ?? process.env,
      stdio: [opts.input !== undefined ? "pipe" : "ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout!.on("data", (d) => (stdout += d));
    child.stderr!.on("data", (d) => (stderr += d));
    const timer = opts.timeoutMs
      ? setTimeout(() => {
          child.kill("SIGKILL");
          reject(new Error(`${cmd} timed out after ${opts.timeoutMs} ms`));
        }, opts.timeoutMs)
      : null;
    const onAbort = () => {
      child.kill("SIGKILL");
      if (timer) clearTimeout(timer);
      reject(new AbortError());
    };
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    child.on("error", (e) => {
      opts.signal?.removeEventListener("abort", onAbort);
      if (timer) clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      opts.signal?.removeEventListener("abort", onAbort);
      if (timer) clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
    if (opts.input !== undefined) {
      child.stdin!.end(opts.input);
    }
  });
}

export class AbortError extends Error {
  constructor() {
    super("cancelado");
    this.name = "AbortError";
  }
}

export function bin(name: "ffmpeg" | "ffprobe" | "whisper") {
  if (name === "ffmpeg") return process.env.FFMPEG_PATH || "ffmpeg";
  if (name === "ffprobe") return process.env.FFPROBE_PATH || "ffprobe";
  return process.env.WHISPER_CLI || "whisper-cli";
}
