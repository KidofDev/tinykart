/** Deterministic Timers for tests: time only moves with `advance()`. */
import type { Timers } from '../util';

export interface FakeTimers extends Timers {
  advance(ms: number): void;
  /** resolves queued microtasks and runs timers that are due */
  flush(): Promise<void>;
  pending(): number;
}

type Entry = { at: number; fn: () => void };

export function createFakeTimers(start = 0): FakeTimers {
  let now = start;
  let nextId = 1;
  const queue = new Map<number, Entry>();

  const nextDue = (): [number, Entry] | null => {
    let best: [number, Entry] | null = null;
    for (const e of queue) {
      if (e[1].at > now) continue;
      if (!best || e[1].at < best[1].at || (e[1].at === best[1].at && e[0] < best[0])) best = e;
    }
    return best;
  };

  const runDue = () => {
    for (let e = nextDue(); e; e = nextDue()) {
      queue.delete(e[0]);
      e[1].fn();
    }
  };

  return {
    now: () => now,
    setTimeout(fn, ms) {
      const id = nextId++;
      queue.set(id, { at: now + Math.max(0, ms), fn });
      return id;
    },
    clearTimeout(h) {
      queue.delete(h as number);
    },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        let nextAt = Infinity;
        for (const e of queue.values()) if (e.at < nextAt) nextAt = e.at;
        if (nextAt > end) break;
        now = Math.max(now, nextAt);
        runDue();
      }
      now = end;
    },
    async flush() {
      for (let i = 0; i < 10; i++) {
        await Promise.resolve();
        runDue();
      }
    },
    pending: () => queue.size,
  };
}
