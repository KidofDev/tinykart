// GÉNÉRÉ par supabase/functions/_shared/sync-vendor.mjs depuis packages/timing-core/src — ne pas modifier.
/**
 * CONTRACT — @chrono/timing-core public types.
 * Owned by the lead. Changing a type here requires a note in .team/DECISIONS.md
 * and a heads-up to every agent (see .team/CONTRACTS.md).
 *
 * Units: time in milliseconds, distance in metres, speed in m/s, angles in degrees
 * (clockwise from true north), accelerations in G (1 G = 9.80665 m/s²).
 */

export interface LatLon {
  lat: number;
  lon: number;
}

export type GpsSourceKind = 'kartbox' | 'phone' | 'replay';

/** One position sample. `t` is on the session clock (GPS time when the source has it). */
export interface GpsFix {
  /** ms, monotonic within a session. For KartBox: derived from iTOW (never from BLE receive time). */
  t: number;
  lat: number;
  lon: number;
  /** m/s, null if unknown (then derived from consecutive fixes). */
  speed: number | null;
  /** degrees 0..360, null if unknown. */
  heading: number | null;
  /** horizontal accuracy in metres, null if unknown. */
  hAcc: number | null;
  /** metres above MSL, optional. */
  alt?: number | null;
  sats?: number | null;
  /** u-blox fixType: 0 none, 2 = 2D, 3 = 3D, 4 = GNSS+DR, 5 = time only. */
  fixType?: number | null;
  source: GpsSourceKind;
}

/** Inertial sample in the box frame, aligned with the GPS clock. */
export interface ImuSample {
  t: number;
  /** accelerations in G */
  ax: number;
  ay: number;
  az: number;
  /** angular rates in deg/s (optional) */
  gx?: number;
  gy?: number;
  gz?: number;
}

/** A timing line (finish line or sector split) defined by its two end points. */
export interface Gate {
  a: LatLon;
  b: LatLon;
}

export interface Track {
  id: string;
  name: string;
  /** ISO 3166-1 alpha-2, optional */
  country?: string | null;
  city?: string | null;
  start: Gate;
  /**
   * Crossing direction of the start line: +1 / -1 = sign of the cross product
   * (see geometry.segmentIntersection), 0 = learnt on the first crossing.
   */
  direction: -1 | 0 | 1;
  /** Split lines in driving order. N splits => N+1 sectors. May be empty. */
  splits: Gate[];
  /** Optional reference outline (for maps and auto-detection). */
  outline?: LatLon[] | null;
  lengthM?: number | null;
  source: 'builtin' | 'user' | 'imported';
  /** Shared catalogue entry (`public_tracks.id`) this track was matched to or published as. */
  publicTrackId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface Lap {
  /** 1-based lap number within the session. */
  n: number;
  /** Session-clock time of the start crossing (interpolated). */
  startT: number;
  /** Session-clock time of the finish crossing (interpolated). */
  endT: number;
  timeMs: number;
  distanceM: number;
  /** Sector times in ms, length = splits.length + 1; null when a split was missed. */
  sectorMs: (number | null)[];
  maxSpeed: number;
  minSpeed: number;
  /** false when the lap is suspicious (missed split, GPS gap > 2 s, too short). */
  valid: boolean;
  /** Index range in the session fix array [startIdx, endIdx] (inclusive). */
  fixRange: [number, number];
}

export type TimingEvent =
  | { type: 'start'; t: number }
  | {
      type: 'sector';
      t: number;
      lapN: number;
      sectorIndex: number;
      sectorMs: number;
      /** vs best sector so far, null if none */
      deltaMs: number | null;
      isBest: boolean;
    }
  | {
      type: 'lap';
      t: number;
      lap: Lap;
      isBest: boolean;
      /** vs previous best lap, null for the first lap */
      deltaMs: number | null;
    };

export interface LiveState {
  /** false until the first start-line crossing */
  running: boolean;
  /** number of the lap in progress (1-based), 0 before start */
  lapN: number;
  lapElapsedMs: number;
  lapDistanceM: number;
  currentSector: number;
  /** Predictive delta vs best lap at the same distance (negative = faster). null if no reference. */
  deltaMs: number | null;
  /** d(delta)/dt sign over the last ~1 s: -1 gaining, 0 stable, +1 losing */
  deltaTrend: -1 | 0 | 1;
  /** Predicted lap time = bestLap.timeMs + deltaMs */
  predictedMs: number | null;
  /**
   * What `deltaMs` / `predictedMs` compare against: the session best lap, the external
   * reference lap (see `TimingEngine.setReferenceLap`), or null when there is no delta.
   */
  deltaReference?: 'session' | 'reference' | null;
  lastLap: Lap | null;
  bestLap: Lap | null;
  bestSectorsMs: (number | null)[];
  /** Sum of best sectors, null until every sector has a time. */
  theoreticalBestMs: number | null;
  speed: number | null;
}

export interface TimingEngineOptions {
  /** Laps shorter than this are ignored (default 15000). */
  minLapMs?: number;
  /** Fixes with hAcc above this are ignored (default 25). */
  maxHAccM?: number;
  /** Extra length added at each end of a gate (default 8 m for user gates, 0 for heading gates). */
  gateMarginM?: number;
}

/** Stateful timing engine. Pure TS, no React, no I/O. One instance per session. */
export interface TimingEngine {
  setTrack(track: Track): void;
  /** Clears laps and state (new session), keeps the track. */
  reset(): void;
  /** Feed a fix in time order. Returns the events triggered by this fix (often empty). */
  push(fix: GpsFix): TimingEvent[];
  getState(): LiveState;
  getLaps(): Lap[];
  /** All fixes accepted since reset (index space of Lap.fixRange). */
  getFixes(): readonly GpsFix[];
  /** Learnt crossing direction (useful to persist on a new track). */
  getDirection(): -1 | 0 | 1;
  /**
   * Optional external reference lap for the live delta (e.g. personal record from an
   * earlier session; its clock may differ, only times relative to `lap.startT` are used).
   * `fixes` is that session's fix array (index space of `lap.fixRange`).
   * mode: 'session-best' ignores the reference, 'reference' always uses it,
   * 'best-of-both' (default) uses it until the session best lap is faster.
   * `null` removes the reference (back to the session best lap).
   */
  setReferenceLap?(
    ref: { fixes: readonly GpsFix[]; lap: Lap } | null,
    mode?: 'session-best' | 'reference' | 'best-of-both',
  ): void;
}

/** Point of a lap trace, sampled along distance. */
export interface TracePoint {
  d: number;
  t: number;
  speed: number;
  lat: number;
  lon: number;
  /** lateral / longitudinal G (GPS-derived or IMU), optional */
  latG?: number;
  lonG?: number;
}

export interface SetupNotes {
  kartId?: string | null;
  tyrePressureFrontBar?: number | null;
  tyrePressureRearBar?: number | null;
  tyreCompound?: string | null;
  sprocketFront?: number | null;
  sprocketRear?: number | null;
  weather?: 'dry' | 'damp' | 'wet' | null;
  airTempC?: number | null;
  trackTempC?: number | null;
  notes?: string | null;
}

export interface SessionSummary {
  id: string;
  trackId: string | null;
  startedAt: number; // epoch ms (wall clock)
  endedAt: number | null;
  source: GpsSourceKind;
  lapCount: number;
  bestLapMs: number | null;
  theoreticalBestMs: number | null;
  consistency: number | null; // 0..100
  setup: SetupNotes;
  name?: string | null;
}

export interface Kart {
  id: string;
  name: string;
  chassis?: string | null;
  engine?: string | null;
  notes?: string | null;
  /** Owned kart (default) or a rental kart at a karting centre. */
  kind?: 'owned' | 'rental';
  /** Same values as the app's `KartType`. */
  kartType?: 'rental' | 'twoStroke' | 'fourStroke' | 'electric' | null;
  /** Number painted on a rental kart (≤ 8 characters). */
  rentalNumber?: string | null;
  /** `public_tracks.id` of the centre a rental kart belongs to. */
  centerTrackId?: string | null;
  createdAt: number;
}
