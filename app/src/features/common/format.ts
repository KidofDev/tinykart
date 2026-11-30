/**
 * Display formatting used by every screen (`lap` / `delta` = timing-core contract formats).
 */
import { formatDelta, formatLap } from '@chrono/timing-core';

// pure modules of the design system (no React): safe in unit tests
import { formatDeltaMs, formatLocaleNumber, PLACEHOLDER } from '@/design/format';

export { formatLocaleNumber, PLACEHOLDER };

/** Signed seconds with U+2212 (design formatter), e.g. axis labels. */
export const formatDeltaMsSafe = (ms: number): string => formatDeltaMs(ms);

export function lap(ms: number | null | undefined, digits: 2 | 3 = 2): string {
  if (ms == null || !Number.isFinite(ms)) return PLACEHOLDER;
  return formatLap(ms, digits);
}

export function delta(ms: number | null | undefined, digits: 2 | 3 = 2): string {
  if (ms == null || !Number.isFinite(ms)) return PLACEHOLDER;
  return formatDelta(ms, digits);
}

export type SpeedUnit = 'kmh' | 'mph';

/** m/s → display unit */
export function speedValue(mps: number | null | undefined, unit: SpeedUnit): number | null {
  if (mps == null || !Number.isFinite(mps)) return null;
  return unit === 'kmh' ? mps * 3.6 : mps * 2.2369363;
}

export function speed(mps: number | null | undefined, unit: SpeedUnit, digits = 0): string {
  const v = speedValue(mps, unit);
  return v == null ? PLACEHOLDER : formatLocaleNumber(v, digits);
}

export function distance(m: number | null | undefined, unit: SpeedUnit, lang?: string): string {
  if (m == null || !Number.isFinite(m)) return PLACEHOLDER;
  if (unit === 'mph') {
    const mi = m / 1609.344;
    return mi < 0.2 ? `${Math.round(m * 1.0936)} yd` : `${formatLocaleNumber(mi, 2, lang)} mi`;
  }
  return m < 1000 ? `${Math.round(m)} m` : `${formatLocaleNumber(m / 1000, 2, lang)} km`;
}

/** i18n key of the speed unit label. */
export function speedUnitKey(unit: SpeedUnit): 'live:labels.speedKmh' | 'live:labels.speedMph' {
  return unit === 'kmh' ? 'live:labels.speedKmh' : 'live:labels.speedMph';
}

/** Consistency score 0..100 for display. */
export function score(v: number | null | undefined): string {
  return v == null || !Number.isFinite(v) ? PLACEHOLDER : String(Math.round(v));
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

/** Parses a user-typed decimal ("2,5" or "2.5"); empty → null. */
export function parseDecimal(s: string): number | null {
  const v = s.trim().replace(',', '.');
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
