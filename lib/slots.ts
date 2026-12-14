import "server-only";
import { AbortError } from "./run";

/**
 * Named in-process semaphores, so several videos can be created at once without every heavy step
 * (Whisper, the AI CLIs) fighting for the CPU at the same time. Shared across Next dev hot reloads.
 */
type Slot = { active: number; queue: { grant: () => void }[] };
const g = globalThis as unknown as { __mytakeSlots?: Map<string, Slot> };
const slots = (g.__mytakeSlots ??= new Map<string, Slot>());

function slot(name: string) {
  let s = slots.get(name);
  if (!s) slots.set(name, (s = { active: 0, queue: [] }));
  return s;
}

/** True when `acquire(name, limit)` would have to wait. */
export function slotBusy(name: string, limit: number) {
  return slot(name).active >= limit;
}

/** Wait for a free slot (FIFO). Rejects with AbortError if `signal` aborts while waiting. Returns release(). */
export function acquire(name: string, limit: number, signal?: AbortSignal): Promise<() => void> {
  const s = slot(name);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    const next = s.queue.shift();
    if (next) next.grant();
    else s.active--;
  };
  if (signal?.aborted) return Promise.reject(new AbortError());
  if (s.active < limit) {
    s.active++;
    return Promise.resolve(release);
  }
  return new Promise((resolve, reject) => {
    const waiter = {
      // The slot passes straight from the releasing holder to this waiter (active stays the same).
      grant: () => {
        signal?.removeEventListener("abort", onAbort);
        resolve(release);
      },
    };
    const onAbort = () => {
      const i = s.queue.indexOf(waiter);
      if (i >= 0) s.queue.splice(i, 1);
      reject(new AbortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    s.queue.push(waiter);
  });
}

/** Run fn while holding a slot of `name`. onWait is called once if it has to queue first. */
export async function withSlot<T>(name: string, limit: number, signal: AbortSignal | undefined, onWait: (() => unknown) | null, fn: () => Promise<T>): Promise<T> {
  if (onWait && slotBusy(name, limit)) await onWait();
  const release = await acquire(name, limit, signal);
  try {
    return await fn();
  } finally {
    release();
  }
}
