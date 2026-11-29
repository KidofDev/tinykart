/**
 * Fixture generator: deterministic simulated sessions on the demo circuit.
 *
 * There is no TS runner installed (no tsx / ts-node), so the files are written by Jest:
 *   GENERATE_FIXTURES=1 npx jest -c packages/timing-core/jest.config.js \
 *     --rootDir packages/timing-core make-fixtures
 * Without the variable, `test/fixtures.test.ts` checks that the committed files still
 * match this generator byte for byte.
 */
import { createDemoTrack, simulateSessionDetailed, type GpsFix, type Track } from '../src';

export interface FixtureFile {
  track: Track;
  fixes: GpsFix[];
}

export interface FixtureSpec {
  file: string;
  hz: number;
  noiseM: number;
  seed: number;
}

export const FIXTURE_LAPS = 8;
export const FIXTURE_LAP_MS = 47500;
export const FIXTURE_JITTER_MS = 900;

export const FIXTURE_SPECS: FixtureSpec[] = [
  // KartBox (u-blox NEO-M9N at 25 Hz, ~0.5 m)
  { file: 'demo-25hz.json', hz: 25, noiseM: 0.5, seed: 2026 },
  // phone GPS at 1 Hz, ~1.5 m
  { file: 'demo-1hz.json', hz: 1, noiseM: 1.5, seed: 2026 },
];

const r7 = (x: number): number => Math.round(x * 1e7) / 1e7;
const r2 = (x: number): number => Math.round(x * 100) / 100;
const r1 = (x: number): number => Math.round(x * 10) / 10;

/** Builds the fixture content (coordinates rounded to 1e-7°, ~1 cm). */
export function makeFixture(spec: FixtureSpec): FixtureFile {
  const track = createDemoTrack();
  const sim = simulateSessionDetailed({
    track,
    laps: FIXTURE_LAPS,
    hz: spec.hz,
    lapTimeMs: FIXTURE_LAP_MS,
    lapJitterMs: FIXTURE_JITTER_MS,
    noiseM: spec.noiseM,
    seed: spec.seed,
  });
  const fixes = sim.fixes.map((f) => ({
    t: f.t,
    lat: r7(f.lat),
    lon: r7(f.lon),
    speed: f.speed == null ? null : r2(f.speed),
    heading: f.heading == null ? null : r1(f.heading),
    hAcc: f.hAcc,
    sats: f.sats ?? null,
    fixType: f.fixType ?? null,
    source: f.source,
  }));
  return { track, fixes };
}

/** True lap times of a fixture (ground truth, before rounding). */
export function fixtureTruth(spec: FixtureSpec): number[] {
  return simulateSessionDetailed({
    track: createDemoTrack(),
    laps: FIXTURE_LAPS,
    hz: spec.hz,
    lapTimeMs: FIXTURE_LAP_MS,
    lapJitterMs: FIXTURE_JITTER_MS,
    noiseM: spec.noiseM,
    seed: spec.seed,
  }).lapTimesMs;
}

/** Serialisation used for the committed files (one fix per line, LF). */
export function serializeFixture(f: FixtureFile): string {
  const lines = f.fixes.map((x) => '    ' + JSON.stringify(x));
  return `{\n  "track": ${JSON.stringify(f.track)},\n  "fixes": [\n${lines.join(',\n')}\n  ]\n}\n`;
}
