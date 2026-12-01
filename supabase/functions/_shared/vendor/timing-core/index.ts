// GÉNÉRÉ par supabase/functions/_shared/sync-vendor.mjs depuis packages/timing-core/src — ne pas modifier.
/**
 * CONTRACT — @chrono/timing-core public API.
 * Signatures are frozen (see .team/CONTRACTS.md). Implementations live in dedicated
 * modules; this file only re-exports them.
 */
export * from './types.ts';

export { createTimingEngine } from './engine.ts';
export type { TimingEngineDebug } from './engine.ts';

export {
  makeProjection,
  segmentIntersection,
  distanceM,
  bearingDeg,
  gateFromHeading,
} from './geometry.ts';
export type { Projection } from './geometry.ts';

export { detectTrack, buildTrackFromFixes } from './tracks.ts';

export {
  lapTrace,
  compareTraces,
  consistencyScore,
  bestSectors,
  theoreticalBest,
  sectorLosses,
  gpsAccelerations,
  summarizeSession,
} from './analysis.ts';

export { createItowClock } from './clock.ts';
export type { ItowClock } from './clock.ts';

export { formatLap, formatDelta } from './format.ts';

export { simulateSession, simulateSessionDetailed, createDemoTrack } from './simulate.ts';
export type { SimulateOptions, SimulatedSession } from './simulate.ts';
