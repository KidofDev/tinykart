/**
 * Display formatting used by every screen.
 * `lap` / `delta` delegate to timing-core (contract formats) and fall back to an
 * identical local implementation while timing-core is still a stub, so screens never crash.
 */
import { formatDelta, formatLap } from '@chrono/timing-core';

const MINUS = '−';

export function localFormatLap(ms: number | null | undefined, digits: 2 | 3 = 2): string {
  if (ms == null || !Number.isFinite(ms)) return '--';
  const neg = ms < 0;
  const unit = digits === 3 ? 1 : 10;
  const total = Math.round(Math.abs(ms) / unit);
  const perSec = digits === 3 ? 1000 : 100;
  const frac = total % perSec;
  const secs = Math.floor(total / perSec);
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  const f = String(frac).padStart(digits, '0');
  const body = m > 0 ? `${m}:${String(s).padStart(2, '0')}.${f}` : `${s}.${f}`;
  return neg ? `${MINUS}${body}` : body;
}

export function localFormatDelta(ms: number | null | undefined, digits: 2 | 3 = 2): string {
  if (ms == null || !Number.isFinite(ms)) return '--';
  const sign = ms < 0 ? MINUS : '+';
  const unit = digits === 3 ? 1 : 10;
  const perSec = digits === 3 ? 1000 : 100;
  const total = Math.round(Math.abs(ms) / unit);
  const s = Math.floor(total / perSec);
  const f = String(total % perSec).padStart(digits, '0');
  return `${sign}${s}.${f}`;
}

export function lap(ms: number | null | undefined, digits: 2 | 3 = 2): string {
  if (ms == null || !Number.isFinite(ms)) return '--';
  try {
    return formatLap(ms, digits);
  } catch {
    return localFormatLap(ms, digits);
  }
}

export function delta(ms: number | null | undefined, digits: 2 | 3 = 2): string {
  if (ms == null || !Number.isFinite(ms)) return '--';
  try {
    return formatDelta(ms, digits);
  } catch {
    return localFormatDelta(ms, digits);
  }
}

export type SpeedUnit = 'kmh' | 'mph';

/** m/s → display unit */
export function speedValue(mps: number | null | undefined, unit: SpeedUnit): number | null {
  if (mps == null || !Number.isFinite(mps)) return null;
  return unit === 'kmh' ? mps * 3.6 : mps * 2.2369363;
}

export function speed(mps: number | null | undefined, unit: SpeedUnit, digits = 0): string {
  const v = speedValue(mps, unit);
  return v == null ? '--' : v.toFixed(digits);
}

export function distance(m: number | null | undefined, unit: SpeedUnit): string {
  if (m == null || !Number.isFinite(m)) return '--';
  if (unit === 'mph') {
    const mi = m / 1609.344;
    return mi < 0.2 ? `${Math.round(m * 1.0936)} yd` : `${mi.toFixed(2)} mi`;
  }
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
}

export function dateTime(epoch: number, lang: string): string {
  const d = new Date(epoch);
  try {
    return d.toLocaleString(lang === 'en' ? 'en-GB' : 'fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function shortDate(epoch: number, lang: string): string {
  const d = new Date(epoch);
  try {
    return d.toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', {
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return d.toISOString().slice(5, 10);
  }
}

/** "1:23.4" → spoken words-friendly "1 23.4" (TTS reads numbers in the current language). */
export function spokenLap(ms: number, decimalSep: string): string {
  const tenths = Math.round(ms / 100);
  const secs = Math.floor(tenths / 10);
  const t = tenths % 10;
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  const sec = `${s}${decimalSep}${t}`;
  return m > 0 ? `${m} ${sec}` : sec;
}

export function spokenDelta(ms: number, decimalSep: string): string {
  const tenths = Math.round(Math.abs(ms) / 100);
  return `${Math.floor(tenths / 10)}${decimalSep}${tenths % 10}`;
}
