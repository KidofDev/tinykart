// GÉNÉRÉ par supabase/functions/_shared/sync-vendor.mjs depuis packages/timing-core/src — ne pas modifier.
/** Display formatting. Uses U+2212 (−) for negative values, U+2013 (–) for "no value". */

export const MINUS = '−';
export const NO_VALUE = '–';

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

/**
 * 83456 → "1:23.46" (digits = 2, default) or "1:23.456" (digits = 3);
 * 59999 → "59.999" (3) ; 3723450 → "1:02:03.45" ; null / NaN → "–".
 * Rounds half away from zero at the requested precision, carrying into minutes/hours.
 */
export function formatLap(ms: number | null | undefined, digits: 2 | 3 = 2): string {
  if (ms == null || !Number.isFinite(ms)) return NO_VALUE;
  const unit = digits === 3 ? 1 : 10;
  const perSec = 1000 / unit;
  let q = Math.round(Math.abs(ms) / unit);
  const neg = ms < 0 && q > 0;
  const frac = q % perSec;
  q = (q - frac) / perSec; // whole seconds
  const s = q % 60;
  q = (q - s) / 60; // whole minutes
  const m = q % 60;
  const h = (q - m) / 60;
  let out: string;
  if (h > 0) out = `${h}:${pad(m, 2)}:${pad(s, 2)}`;
  else if (m > 0) out = `${m}:${pad(s, 2)}`;
  else out = String(s);
  return `${neg ? MINUS : ''}${out}.${pad(frac, digits)}`;
}

/**
 * -1234 → "−1.23", 560 → "+0.56", 0 → "+0.00" ; a value that rounds to zero is "+0.00".
 * Always seconds (no minutes): 61234 → "+61.23". null / NaN → "–".
 */
export function formatDelta(ms: number | null | undefined, digits: 2 | 3 = 2): string {
  if (ms == null || !Number.isFinite(ms)) return NO_VALUE;
  const unit = digits === 3 ? 1 : 10;
  const perSec = 1000 / unit;
  const q = Math.round(Math.abs(ms) / unit);
  const sign = ms < 0 && q > 0 ? MINUS : '+';
  const frac = q % perSec;
  return `${sign}${(q - frac) / perSec}.${pad(frac, digits)}`;
}
