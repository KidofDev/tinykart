/**
 * CONTRACT — @chrono/timing-core public API.
 * Signatures are frozen (see .team/CONTRACTS.md). Bodies are stubs until the
 * `timing` agent implements them in dedicated modules and re-exports them here.
 */
import type {
  GpsFix,
  ImuSample,
  Lap,
  LatLon,
  SessionSummary,
  Track,
  TimingEngine,
  TimingEngineOptions,
  TracePoint,
} from './types';

export * from './types';

const todo = (name: string): never => {
  throw new Error(`timing-core: ${name} not implemented yet`);
};

// ---------- engine ----------
export function createTimingEngine(_opts?: TimingEngineOptions): TimingEngine {
  return todo('createTimingEngine');
}

// ---------- geometry ----------
export interface Projection {
  fwd(p: LatLon): [number, number];
  inv(x: number, y: number): LatLon;
}
/** Local equirectangular projection centred on `origin` (metres). */
export function makeProjection(_origin: LatLon): Projection {
  return todo('makeProjection');
}
/** Intersection of segment p1→p2 with a→b in projected metres; `side` = sign of the cross product. */
export function segmentIntersection(
  _p1: [number, number],
  _p2: [number, number],
  _a: [number, number],
  _b: [number, number],
): { u: number; v: number; side: -1 | 1 } | null {
  return todo('segmentIntersection');
}
export function distanceM(_a: LatLon, _b: LatLon): number {
  return todo('distanceM');
}
export function bearingDeg(_a: LatLon, _b: LatLon): number {
  return todo('bearingDeg');
}
/** Gate of `halfWidthM` each side, perpendicular to `headingDeg`, centred on `c`. */
export function gateFromHeading(_c: LatLon, _headingDeg: number, _halfWidthM?: number) {
  return todo('gateFromHeading') as { a: LatLon; b: LatLon };
}

// ---------- tracks ----------
/** Nearest track whose start line is within `radiusM` (default 1500 m), or null. */
export function detectTrack(
  _pos: LatLon,
  _tracks: readonly Track[],
  _radiusM?: number,
): Track | null {
  return todo('detectTrack');
}
/**
 * Builds a track from one driven lap: start gate at `startIdx`, auto splits at
 * thirds of the distance (or `splitCount`), outline from the fixes.
 */
export function buildTrackFromFixes(
  _fixes: readonly GpsFix[],
  _opts: { name: string; startIdx?: number; splitCount?: number; id: string; now: number },
): Track {
  return todo('buildTrackFromFixes');
}

// ---------- analysis ----------
/** Resamples a lap every `stepM` metres (default 2 m). */
export function lapTrace(
  _fixes: readonly GpsFix[],
  _lap: Lap,
  _opts?: { stepM?: number; imu?: readonly ImuSample[] },
): TracePoint[] {
  return todo('lapTrace');
}
/** Time delta of `cmp` vs `ref` along distance (negative = cmp faster). */
export function compareTraces(
  _ref: readonly TracePoint[],
  _cmp: readonly TracePoint[],
): { d: number; deltaMs: number }[] {
  return todo('compareTraces');
}
/** 0..100, from the coefficient of variation of valid laps (excluding out/in laps). */
export function consistencyScore(_laps: readonly Lap[]): number | null {
  return todo('consistencyScore');
}
export function bestSectors(_laps: readonly Lap[]): (number | null)[] {
  return todo('bestSectors');
}
export function theoreticalBest(_laps: readonly Lap[]): number | null {
  return todo('theoreticalBest');
}
/** Coach: average time lost per sector vs best sector, sorted worst first. */
export function sectorLosses(
  _laps: readonly Lap[],
): { sectorIndex: number; avgLossMs: number; bestMs: number }[] {
  return todo('sectorLosses');
}
/** GPS-derived lateral/longitudinal acceleration in G. */
export function gpsAccelerations(
  _fixes: readonly GpsFix[],
): { t: number; latG: number; lonG: number }[] {
  return todo('gpsAccelerations');
}
export function summarizeSession(
  _input: Omit<SessionSummary, 'lapCount' | 'bestLapMs' | 'theoreticalBestMs' | 'consistency'> & {
    laps: readonly Lap[];
  },
): SessionSummary {
  return todo('summarizeSession');
}

// ---------- clock ----------
/** Converts u-blox iTOW (ms of GPS week) to a monotonic session clock, handling week rollover. */
export interface ItowClock {
  toSession(iTOW: number): number;
  reset(): void;
}
export function createItowClock(): ItowClock {
  return todo('createItowClock');
}

// ---------- formatting ----------
/** 83456 → "1:23.456" (digits = 3) or "1:23.46" (digits = 2, default). */
export function formatLap(_ms: number | null | undefined, _digits?: 2 | 3): string {
  return todo('formatLap');
}
/** -1234 → "−1.23", 560 → "+0.56". Uses U+2212 for minus. */
export function formatDelta(_ms: number | null | undefined, _digits?: 2 | 3): string {
  return todo('formatDelta');
}

// ---------- replay / simulation ----------
/** Deterministic synthetic lap generator for tests and the in-app simulator. */
export function simulateSession(_opts: {
  track: Track;
  laps: number;
  hz: number;
  lapTimeMs: number;
  noiseM?: number;
  seed?: number;
  startT?: number;
}): GpsFix[] {
  return todo('simulateSession');
}
