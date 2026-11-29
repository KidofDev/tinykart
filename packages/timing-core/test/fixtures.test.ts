import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { theoreticalBest, type GpsFix, type Track } from '../src';
import {
  FIXTURE_LAPS,
  FIXTURE_SPECS,
  fixtureTruth,
  makeFixture,
  serializeFixture,
} from '../scripts/make-fixtures';
import { maxAbs, runEngine } from './helpers';

const dir = join(__dirname, '..', 'fixtures');

describe.each(FIXTURE_SPECS)('fixture $file', (spec) => {
  const path = join(dir, spec.file);
  const raw = readFileSync(path, 'utf8');
  const data = JSON.parse(raw) as { track: Track; fixes: GpsFix[] };

  it('is up to date with the generator and < 2 MB', () => {
    expect(raw).toBe(serializeFixture(makeFixture(spec)));
    expect(statSync(path).size).toBeLessThan(2 * 1024 * 1024);
  });

  it('has a ~1 km, 3-sector track and the expected rate', () => {
    expect(data.track.splits).toHaveLength(2);
    expect(data.track.lengthM).toBeGreaterThan(900);
    expect(data.fixes[1]!.t - data.fixes[0]!.t).toBe(1000 / spec.hz);
  });

  it('is timed within the accuracy budget', () => {
    const { laps } = runEngine(data.track, data.fixes);
    expect(laps).toHaveLength(FIXTURE_LAPS);
    expect(laps.every((l) => l.valid)).toBe(true);
    const truth = fixtureTruth(spec);
    const err = maxAbs(laps.map((l, k) => l.timeMs - (truth[k] as number)));
    expect(err).toBeLessThan(spec.hz >= 25 ? 50 : 250);
    expect(theoreticalBest(laps)).not.toBeNull();
  });
});
