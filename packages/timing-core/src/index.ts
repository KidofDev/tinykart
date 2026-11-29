/**
 * CONTRACT — @chrono/timing-core public API.
 * Signatures are frozen (see .team/CONTRACTS.md). Implementations live in dedicated
 * modules; this file only re-exports them.
 */
export * from './types';

export { createTimingEngine } from './engine';
export type { TimingEngineDebug } from './engine';

export {
  makeProjection,
  segmentIntersection,
  distanceM,
  bearingDeg,
  gateFromHeading,
} from './geometry';
export type { Projection } from './geometry';

export { detectTrack, buildTrackFromFixes } from './tracks';

export {
  lapTrace,
  compareTraces,
  consistencyScore,
  bestSectors,
  theoreticalBest,
  sectorLosses,
  gpsAccelerations,
  summarizeSession,
} from './analysis';

export { createItowClock } from './clock';
export type { ItowClock } from './clock';

export { formatLap, formatDelta } from './format';

export { simulateSession, simulateSessionDetailed, createDemoTrack } from './simulate';
export type { SimulateOptions, SimulatedSession } from './simulate';
