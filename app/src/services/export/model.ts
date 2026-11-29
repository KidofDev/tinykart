import type { GpsFix, ImuSample, Lap, Track } from '@chrono/timing-core';

import type { StoredSession } from '@/services/contracts';

/** Everything needed to serialise one session. */
export interface SessionBundle {
  session: StoredSession;
  track: Track | null;
  fixes: GpsFix[];
  imu: ImuSample[];
}

/** Result of parsing a foreign file: raw fixes (session clock starting at 0) + metadata. */
export interface ParsedTrace {
  name: string | null;
  /** epoch ms of the first fix when the file carries absolute time */
  startedAt: number | null;
  fixes: GpsFix[];
}

export class ImportError extends Error {
  constructor(
    public readonly code: 'unknown-format' | 'invalid' | 'empty' | 'unsupported-version',
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'ImportError';
  }
}

/** Lap number and 0-based sector of every fix (null outside timed laps). */
export function annotateFixes(
  fixes: readonly GpsFix[],
  laps: readonly Lap[],
): { lap: number | null; sector: number | null }[] {
  const out = fixes.map(() => ({ lap: null as number | null, sector: null as number | null }));
  for (const lap of laps) {
    const [from, to] = lap.fixRange;
    // sector boundaries on the session clock; unknown after a missed split
    const bounds: number[] = [];
    let acc = lap.startT;
    for (const s of lap.sectorMs) {
      if (s == null) break;
      acc += s;
      bounds.push(acc);
    }
    for (let i = Math.max(0, from); i <= Math.min(to, fixes.length - 1); i++) {
      const slot = out[i]!;
      if (slot.lap != null) continue;
      slot.lap = lap.n;
      const t = fixes[i]!.t;
      let sector: number | null = null;
      for (let k = 0; k < bounds.length; k++) {
        if (t <= bounds[k]!) {
          sector = k;
          break;
        }
      }
      if (sector == null && bounds.length === lap.sectorMs.length) sector = bounds.length - 1;
      slot.sector = sector;
    }
  }
  return out;
}

/** Wall-clock epoch ms of a fix: session start + offset from the first fix. */
export function wallClock(startedAt: number, firstT: number, t: number): number {
  return Math.round(startedAt + (t - firstT));
}

export function slug(s: string): string {
  return (
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 40) || 'session'
  );
}

export function fileBaseName(b: SessionBundle): string {
  const d = new Date(b.session.startedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  return `chronokart-${slug(b.session.name ?? b.track?.name ?? 'session')}-${date}`;
}

export const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
