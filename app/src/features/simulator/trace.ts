/** Simulator traces: bundled demo track (+ synthetic laps) and `{track, fixes}` JSON files. */
import { simulateSession, type GpsFix, type Track } from '@chrono/timing-core';

import demo from '../../../assets/traces/demo-track.json';

export interface TraceFile {
  track: Track;
  fixes: GpsFix[];
}

export const DEMO_LAPS = 10;
export const DEMO_HZ = 10;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isLatLon = (v: unknown): v is { lat: number; lon: number } =>
  !!v &&
  typeof v === 'object' &&
  isNum((v as { lat: unknown }).lat) &&
  isNum((v as { lon: unknown }).lon);

export function parseTraceFile(text: string): TraceFile {
  const j = JSON.parse(text) as Partial<TraceFile>;
  const tr = j.track as Track | undefined;
  if (
    !tr ||
    typeof tr.id !== 'string' ||
    !tr.start ||
    !isLatLon(tr.start.a) ||
    !isLatLon(tr.start.b)
  ) {
    throw new Error('invalid track');
  }
  const fixes = Array.isArray(j.fixes) ? j.fixes : [];
  for (const f of fixes) if (!isLatLon(f) || !isNum(f.t)) throw new Error('invalid fix');
  const track: Track = {
    ...tr,
    name: tr.name || 'Trace',
    direction: tr.direction === 1 || tr.direction === -1 ? tr.direction : 0,
    splits: Array.isArray(tr.splits) ? tr.splits : [],
    source: tr.source ?? 'imported',
    createdAt: isNum(tr.createdAt) ? tr.createdAt : 0,
    updatedAt: isNum(tr.updatedAt) ? tr.updatedAt : 0,
  };
  return {
    track,
    fixes: fixes.map((f) => ({
      ...f,
      speed: f.speed ?? null,
      heading: f.heading ?? null,
      hAcc: f.hAcc ?? null,
      source: 'replay' as const,
    })),
  };
}

/** Demo track from assets + synthetic laps (deterministic) when the file has no fixes. */
export function buildDemoReplay(track: Track = (demo as unknown as TraceFile).track): TraceFile {
  const file = demo as unknown as TraceFile;
  if (track.id === file.track.id && file.fixes.length > 0) return { track, fixes: file.fixes };
  const lengthM = track.lengthM ?? 900;
  const lapTimeMs = Math.round((lengthM / 17) * 1000); // ~61 km/h average
  const fixes = simulateSession({
    track,
    laps: DEMO_LAPS,
    hz: DEMO_HZ,
    lapTimeMs,
    noiseM: 0.6,
    seed: 7,
  }).map((f) => ({ ...f, source: 'replay' as const }));
  return { track, fixes };
}
