/**
 * Pure session analysis for the end-of-session summary and the session detail screen.
 */
import {
  bestSectors,
  consistencyScore,
  sectorLosses,
  theoreticalBest,
  type Lap,
  type SessionSummary,
} from '@chrono/timing-core';

import type { StoredSession } from '@/services/contracts';

export interface SessionInsights {
  bestLap: Lap | null;
  theoreticalMs: number | null;
  consistency: number | null;
  /** best lap of this session minus best lap of the previous session on the track */
  progressionMs: number | null;
  previousBestMs: number | null;
  /** sector where the most time is lost on average (0-based) */
  worstSector: { sectorIndex: number; avgLossMs: number } | null;
  bestSectorsMs: (number | null)[];
  validLaps: number;
  /** best lap of all time on this track before this session */
  isRecord: boolean;
}

export function bestValidLap(laps: readonly Lap[]): Lap | null {
  let best: Lap | null = null;
  for (const l of laps) if (l.valid && (!best || l.timeMs < best.timeMs)) best = l;
  return best;
}

export function computeInsights(
  session: StoredSession,
  history: readonly SessionSummary[],
): SessionInsights {
  const laps = session.laps;
  const bestLap = bestValidLap(laps);
  const previous = history
    .filter(
      (s) =>
        s.id !== session.id &&
        s.trackId != null &&
        s.trackId === session.trackId &&
        s.startedAt < session.startedAt &&
        s.bestLapMs != null,
    )
    .sort((a, b) => b.startedAt - a.startedAt);
  const previousBestMs = previous[0]?.bestLapMs ?? null;
  const allTimeBefore = previous.reduce<number | null>(
    (m, s) => (s.bestLapMs != null && (m == null || s.bestLapMs < m) ? s.bestLapMs : m),
    null,
  );
  const losses = laps.length > 1 ? sectorLosses(laps) : [];
  const worst = losses.find((l) => l.avgLossMs > 0) ?? null;
  return {
    bestLap,
    theoreticalMs: session.theoreticalBestMs ?? theoreticalBest(laps),
    consistency: session.consistency ?? consistencyScore(laps),
    progressionMs: bestLap && previousBestMs != null ? bestLap.timeMs - previousBestMs : null,
    previousBestMs,
    worstSector: worst ? { sectorIndex: worst.sectorIndex, avgLossMs: worst.avgLossMs } : null,
    bestSectorsMs: bestSectors(laps),
    validLaps: laps.filter((l) => l.valid).length,
    isRecord: bestLap != null && (allTimeBefore == null || bestLap.timeMs < allTimeBefore),
  };
}

export type SectorTone = 'best' | 'good' | 'slow' | 'missing';

/** Colour class of one sector time vs the session's best sector. */
export function sectorTone(ms: number | null, bestMs: number | null): SectorTone {
  if (ms == null) return 'missing';
  if (bestMs == null || ms <= bestMs) return 'best';
  return ms - bestMs <= Math.max(100, bestMs * 0.01) ? 'good' : 'slow';
}

/** Laps proposed when opening the comparison: best valid lap vs the selected / next valid lap. */
export function defaultComparePair(
  laps: readonly Lap[],
  best: Lap | null,
  selected: Lap | null,
): [number, number] {
  const valid = laps.filter((l) => l.valid);
  const pool = valid.length >= 2 ? valid : laps;
  const a = best?.n ?? pool[0]!.n;
  const b = selected && selected.n !== a ? selected.n : (pool.find((l) => l.n !== a) ?? pool[1]!).n;
  return [a, b];
}
