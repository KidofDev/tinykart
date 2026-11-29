/**
 * Re-times a recorded session against a (new or edited) track: replays the stored fixes into
 * a fresh engine and stores the resulting laps + summary. Used when a track is created from
 * a session trace, so that session gets laps and sectors.
 */
import {
  createTimingEngine,
  summarizeSession,
  type GpsFix,
  type Lap,
  type SessionSummary,
  type TimingEngineOptions,
  type Track,
} from '@chrono/timing-core';

import type { SessionsRepo } from '@/services/contracts';

export function timeFixes(
  track: Track,
  fixes: readonly GpsFix[],
  opts?: TimingEngineOptions,
): { laps: Lap[]; acceptedFixes: readonly GpsFix[]; direction: -1 | 0 | 1 } {
  const engine = createTimingEngine(opts);
  engine.setTrack(track);
  for (const f of fixes) engine.push(f);
  return {
    laps: engine.getLaps(),
    acceptedFixes: engine.getFixes(),
    direction: engine.getDirection(),
  };
}

export async function retimeSession(
  sessions: SessionsRepo,
  sessionId: string,
  track: Track,
  opts?: TimingEngineOptions,
): Promise<SessionSummary | null> {
  const session = await sessions.get(sessionId);
  if (!session) return null;
  const fixes = await sessions.getFixes(sessionId);
  const { laps, acceptedFixes } = timeFixes(track, fixes, opts);
  // Lap.fixRange indexes the engine's accepted fixes: they must match the stored ones
  if (acceptedFixes.length !== fixes.length) {
    const { laps: allLaps } = timeFixes(track, fixes, { ...opts, maxHAccM: Infinity });
    return store(allLaps);
  }
  return store(laps);

  async function store(l: Lap[]) {
    const {
      laps: _old,
      lapCount: _c,
      bestLapMs: _b,
      theoreticalBestMs: _t,
      consistency: _k,
      ...base
    } = session!;
    const summary = summarizeSession({ ...base, trackId: track.id, laps: l });
    await sessions.finish(sessionId, l, summary);
    return summary;
  }
}
