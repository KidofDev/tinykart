/**
 * Display formatters used by design components. They are worklets (callable on the UI thread by
 * Reanimated) and follow the same conventions as `formatLap` / `formatDelta` of
 * @chrono/timing-core (see CONTRACTS.md): `1:23.46`, `59.999`, `−1.23` (U+2212), `+0.00`.
 * Feature code should keep using timing-core's formatters; these exist so the design system has
 * no runtime dependency on the engine and can format on the UI thread.
 */

export const MINUS = '−';
export const PLACEHOLDER = '—';

/**
 * Lap / clock time. `mode: 'floor'` for a running clock (never shows a value it has not reached),
 * `'round'` for finished laps (matches timing-core).
 */
export function formatTime(
  ms: number | null | undefined,
  digits: 1 | 2 | 3 = 2,
  mode: 'round' | 'floor' = 'round',
): string {
  'worklet';
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return PLACEHOLDER;
  const unit = digits === 1 ? 100 : digits === 2 ? 10 : 1;
  const neg = ms < 0;
  const abs = Math.abs(ms);
  const units = mode === 'floor' ? Math.floor(abs / unit) : Math.round(abs / unit);
  const perSecond = 1000 / unit;
  const totalSeconds = Math.floor(units / perSecond);
  const frac = units - totalSeconds * perSecond;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds - minutes * 60;
  const fracStr = String(frac).padStart(digits, '0');
  const body =
    minutes > 0
      ? `${minutes}:${String(seconds).padStart(2, '0')}.${fracStr}`
      : `${seconds}.${fracStr}`;
  return neg ? MINUS + body : body;
}

/** Signed delta in seconds: `−1.23`, `+0.42`, `+0.00`. */
export function formatDeltaMs(ms: number | null | undefined, digits: 1 | 2 | 3 = 2): string {
  'worklet';
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return PLACEHOLDER;
  const unit = digits === 1 ? 100 : digits === 2 ? 10 : 1;
  const units = Math.round(Math.abs(ms) / unit);
  const sign = units === 0 || ms > 0 ? '+' : MINUS;
  const perSecond = 1000 / unit;
  const seconds = Math.floor(units / perSecond);
  const frac = String(units - seconds * perSecond).padStart(digits, '0');
  return `${sign}${seconds}.${frac}`;
}

export type DeltaTone = 'faster' | 'slower' | 'neutral';

/** Negative delta = faster. Within ±`deadbandMs` (or null) the tone is neutral. */
export function deltaTone(ms: number | null | undefined, deadbandMs = 0): DeltaTone {
  'worklet';
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return 'neutral';
  if (ms < -deadbandMs) return 'faster';
  if (ms > deadbandMs) return 'slower';
  return 'neutral';
}
