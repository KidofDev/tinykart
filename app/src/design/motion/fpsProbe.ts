/**
 * Dev utility: measures frame pacing, on the UI thread (Reanimated frame callback) and on the
 * JS thread (requestAnimationFrame), and counts missed frames. Used by qa for `.team/PERF.md`.
 * Not shipped to users: mount it from a dev-only screen or behind `__DEV__`.
 *
 *   const probe = useFpsProbe({ onReport: (r) => console.log(formatFrameReport(r)) });
 *   probe.start(); … probe.stop();
 *
 * A frame is "missed" when the gap since the previous one spans more than one refresh
 * interval (a 50 ms gap at 60 Hz = 2 missed frames).
 */
import { useCallback, useEffect, useRef } from 'react';
import { runOnJS, useFrameCallback, useSharedValue } from 'react-native-reanimated';

export interface FrameStats {
  /** frames observed */
  frames: number;
  /** frames that should have been drawn but were not */
  dropped: number;
  /** longest gap between two frames (ms) */
  worstMs: number;
  /** sum of the gaps (ms) */
  totalMs: number;
}

export interface FrameReport extends FrameStats {
  thread: 'ui' | 'js';
  /** average frames per second over the window */
  fps: number;
  /** dropped / (frames + dropped), 0 … 1 */
  droppedRatio: number;
}

export const emptyFrameStats = (): FrameStats => ({
  frames: 0,
  dropped: 0,
  worstMs: 0,
  totalMs: 0,
});

/** Adds one frame gap to the stats (pure; runs as a worklet on the UI thread). */
export function recordFrame(stats: FrameStats, gapMs: number, refreshHz = 60): FrameStats {
  'worklet';
  if (!(gapMs > 0)) return stats;
  const interval = 1000 / refreshHz;
  // 1.5 intervals of tolerance: vsync jitter is not a missed frame
  const missed = gapMs > interval * 1.5 ? Math.round(gapMs / interval) - 1 : 0;
  return {
    frames: stats.frames + 1,
    dropped: stats.dropped + missed,
    worstMs: Math.max(stats.worstMs, gapMs),
    totalMs: stats.totalMs + gapMs,
  };
}

export function toReport(stats: FrameStats, thread: 'ui' | 'js'): FrameReport {
  const fps = stats.totalMs > 0 ? (stats.frames * 1000) / stats.totalMs : 0;
  const all = stats.frames + stats.dropped;
  return { ...stats, thread, fps, droppedRatio: all > 0 ? stats.dropped / all : 0 };
}

export function formatFrameReport(r: FrameReport): string {
  return (
    `[fps:${r.thread}] ${r.fps.toFixed(1)} fps · ${r.frames} frames · ${r.dropped} dropped ` +
    `(${(r.droppedRatio * 100).toFixed(1)} %) · worst ${r.worstMs.toFixed(1)} ms`
  );
}

export interface FpsProbeOptions {
  /** Called every `intervalMs` with the UI-thread report of that window. */
  onReport?: (r: FrameReport) => void;
  /** Report window (ms, default 1000). */
  intervalMs?: number;
  /** Display refresh rate used to count missed frames (default 60). */
  refreshHz?: number;
  /** Also measure the JS thread with requestAnimationFrame (default true). */
  js?: boolean;
  /** Start immediately (default false). */
  autostart?: boolean;
}

/** UI-thread (and optionally JS-thread) frame probe. */
export function useFpsProbe({
  onReport,
  intervalMs = 1000,
  refreshHz = 60,
  js = true,
  autostart = false,
}: FpsProbeOptions = {}) {
  const stats = useSharedValue<FrameStats>(emptyFrameStats());
  const windowStart = useSharedValue(-1);
  const report = useRef(onReport);
  useEffect(() => {
    report.current = onReport;
  }, [onReport]);
  const jsStop = useRef<(() => void) | null>(null);

  const emit = useCallback((s: FrameStats) => report.current?.(toReport(s, 'ui')), []);

  const frame = useFrameCallback((f) => {
    'worklet';
    if (f.timeSincePreviousFrame != null) {
      stats.set(recordFrame(stats.get(), f.timeSincePreviousFrame, refreshHz));
    }
    if (windowStart.get() < 0) windowStart.set(f.timestamp);
    if (f.timestamp - windowStart.get() >= intervalMs) {
      runOnJS(emit)(stats.get());
      stats.set(emptyFrameStats());
      windowStart.set(f.timestamp);
    }
  }, autostart);

  const stop = useCallback(() => {
    frame.setActive(false);
    jsStop.current?.();
    jsStop.current = null;
  }, [frame]);

  const start = useCallback(() => {
    stats.set(emptyFrameStats());
    windowStart.set(-1);
    frame.setActive(true);
    if (js && !jsStop.current) {
      jsStop.current = startJsFrameProbe({
        intervalMs,
        refreshHz,
        onReport: (r) => report.current?.(r),
      });
    }
  }, [frame, js, intervalMs, refreshHz, stats, windowStart]);

  useEffect(() => () => jsStop.current?.(), []);

  return { start, stop, read: () => toReport(stats.get(), 'ui') };
}

/**
 * JS-thread probe (requestAnimationFrame). Returns a stop function. A busy JS thread shows here
 * first; the Live screen must stay smooth on the UI thread even when this one drops frames.
 */
export function startJsFrameProbe({
  onReport,
  intervalMs = 1000,
  refreshHz = 60,
}: {
  onReport: (r: FrameReport) => void;
  intervalMs?: number;
  refreshHz?: number;
}): () => void {
  let stats = emptyFrameStats();
  let last: number | null = null;
  let windowStart: number | null = null;
  let id: number | null = null;
  const tick = (now: number) => {
    if (last != null) stats = recordFrame(stats, now - last, refreshHz);
    last = now;
    if (windowStart == null) windowStart = now;
    if (now - windowStart >= intervalMs) {
      onReport(toReport(stats, 'js'));
      stats = emptyFrameStats();
      windowStart = now;
    }
    id = requestAnimationFrame(tick);
  };
  id = requestAnimationFrame(tick);
  return () => {
    if (id != null) cancelAnimationFrame(id);
    id = null;
  };
}
