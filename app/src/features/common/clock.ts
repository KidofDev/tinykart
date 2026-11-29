/**
 * Worklet-safe chrono formatting (runs on the UI thread for the 60 fps lap clock).
 * Same output as timing-core `formatLap` with 2 digits ("1:23.46", "59.99"),
 * except that it truncates instead of rounding so a running clock never jumps ahead.
 */
export function formatRunningClock(ms: number): string {
  'worklet';
  if (!Number.isFinite(ms) || ms < 0) return '0.00';
  const cs = Math.floor(ms / 10);
  const m = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  const cc = c < 10 ? `0${c}` : `${c}`;
  if (m === 0) return `${s}.${cc}`;
  const ss = s < 10 ? `0${s}` : `${s}`;
  return `${m}:${ss}.${cc}`;
}

/**
 * Extrapolates the lap clock between two fixes.
 * `anchorMs` = lap elapsed at the last fix, `anchorAt` = performance clock at that fix,
 * `rate` = replay speed (1 for live). Capped at `maxExtrapolateMs` past the anchor so the
 * clock freezes instead of drifting when the signal is lost.
 */
export function extrapolateLapMs(
  anchorMs: number,
  anchorAt: number,
  now: number,
  rate: number,
  maxExtrapolateMs = 2000,
): number {
  'worklet';
  const ahead = Math.max(0, (now - anchorAt) * rate);
  return anchorMs + Math.min(ahead, maxExtrapolateMs * rate);
}
