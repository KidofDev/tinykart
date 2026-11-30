/** Small shared helpers for the GPS / BLE services (no React, no native modules). */
import type { Unsubscribe } from '../contracts';

export interface Emitter<T> {
  on(cb: (v: T) => void): Unsubscribe;
  emit(v: T): void;
  size(): number;
  clear(): void;
}

/** Synchronous emitter; a throwing listener never prevents the others from running. */
export function createEmitter<T>(): Emitter<T> {
  const listeners = new Set<(v: T) => void>();
  return {
    on(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    emit(v) {
      for (const l of [...listeners]) {
        try {
          l(v);
        } catch (e) {
          // keep the data path alive; surface the bug in dev
          if (__DEV__) console.error(e);
        }
      }
    },
    size: () => listeners.size,
    clear: () => listeners.clear(),
  };
}

/** Injectable time source (tests use a fake one or jest fake timers). */
export interface Timers {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const realTimers: Timers = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

/** Repeats `fn` every `ms` until the returned function is called. */
export function every(timers: Timers, ms: number, fn: () => void): () => void {
  let handle: unknown = null;
  let stopped = false;
  const tick = () => {
    if (stopped) return;
    fn();
    if (!stopped) handle = timers.setTimeout(tick, ms);
  };
  handle = timers.setTimeout(tick, ms);
  return () => {
    stopped = true;
    if (handle !== null) timers.clearTimeout(handle);
  };
}

/**
 * Fixes per second over a sliding window (default 2 s). Decays towards 0 when the stream
 * stalls because the span is measured up to `now`, not up to the newest sample.
 */
export function createRateMeter(windowMs = 2000) {
  let stamps: number[] = [];
  const prune = (now: number) => {
    const from = now - windowMs;
    let i = 0;
    while (i < stamps.length && (stamps[i] ?? 0) < from) i++;
    if (i > 0) stamps = stamps.slice(i);
  };
  return {
    push(now: number) {
      stamps.push(now);
      prune(now);
    },
    rate(now: number): number {
      prune(now);
      const oldest = stamps[0];
      const newest = stamps[stamps.length - 1];
      if (stamps.length < 2 || oldest === undefined || newest === undefined) return 0;
      let span = newest - oldest;
      const avgGap = span / (stamps.length - 1);
      const sinceNewest = now - newest;
      if (sinceNewest > avgGap) span += sinceNewest - avgGap; // stalled: decay
      if (span <= 0) return 0;
      return Math.round(((stamps.length - 1) * 1000 * 10) / span) / 10;
    },
    reset() {
      stamps = [];
    },
  };
}

/** Status error (non-fatal) when « Continuer écran éteint » is on but background updates are not possible. */
export const BACKGROUND_UNAVAILABLE = 'backgroundUnavailable';
