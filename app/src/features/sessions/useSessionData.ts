import { useMemo } from 'react';

import {
  gpsAccelerations,
  lapTrace,
  type GpsFix,
  type ImuSample,
  type Kart,
  type Lap,
  type TracePoint,
  type Track,
} from '@chrono/timing-core';

import type { StoredSession } from '@/services/contracts';

import { useFocusData, useServices } from '../common/hooks';

export interface SessionData {
  session: StoredSession;
  track: Track | null;
  fixes: GpsFix[];
  imu: ImuSample[];
  karts: Kart[];
}

export function useSessionData(id: string) {
  const s = useServices();
  return useFocusData<SessionData | null>(async () => {
    const session = await s.repos.sessions.get(id);
    if (!session) return null;
    const [track, fixes, imu, karts] = await Promise.all([
      session.trackId ? s.repos.tracks.get(session.trackId) : Promise.resolve(null),
      s.repos.sessions.getFixes(id),
      s.repos.sessions.getImu(id),
      s.repos.karts.list(),
    ]);
    return { session, track, fixes, imu, karts };
  }, id);
}

export function safeTrace(data: SessionData | null | undefined, lap: Lap | null): TracePoint[] {
  if (!data || !lap) return [];
  try {
    return lapTrace(data.fixes, lap, { imu: data.imu.length ? data.imu : undefined });
  } catch {
    return [];
  }
}

export function useLapTrace(data: SessionData | null | undefined, lap: Lap | null): TracePoint[] {
  return useMemo(() => safeTrace(data, lap), [data, lap]);
}

/** Lateral / longitudinal G of a lap: from the trace (IMU) when present, GPS-derived otherwise. */
export function lapAccelerations(
  data: SessionData | null | undefined,
  lap: Lap | null,
  trace: readonly TracePoint[],
): { latG: number; lonG: number }[] {
  const fromTrace = trace
    .filter((p) => p.latG != null && p.lonG != null)
    .map((p) => ({ latG: p.latG!, lonG: p.lonG! }));
  if (fromTrace.length > 10) return fromTrace;
  if (!data || !lap) return [];
  try {
    const fx = data.fixes.slice(lap.fixRange[0], lap.fixRange[1] + 1);
    return gpsAccelerations(fx).map((a) => ({ latG: a.latG, lonG: a.lonG }));
  } catch {
    return [];
  }
}
