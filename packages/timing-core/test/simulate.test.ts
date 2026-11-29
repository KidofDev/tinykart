import { createDemoTrack, distanceM, simulateSession, simulateSessionDetailed } from '../src';
import { createRng } from '../src/simulate';
import { demo, ORIGIN, runEngine } from './helpers';

describe('simulator', () => {
  it('demo track: ~1 km, 3 sectors, rounded coordinates', () => {
    expect(demo.lengthM).toBeGreaterThan(900);
    expect(demo.lengthM).toBeLessThan(1200);
    expect(demo.splits).toHaveLength(2);
    expect(demo.start.a.lat * 1e7).toBeCloseTo(Math.round(demo.start.a.lat * 1e7), 6);
    const other = createDemoTrack({ lat: 45, lon: 5 }, 'x', 7);
    expect(other).toMatchObject({ id: 'x', createdAt: 7 });
    expect(distanceM(other.start.a, { lat: 45, lon: 5 })).toBeCloseTo(15, 0);
  });

  it('is deterministic for a seed and varies with it', () => {
    const o = { track: demo, laps: 1, hz: 5, lapTimeMs: 45000, noiseM: 1 };
    const a = simulateSession({ ...o, seed: 9 });
    expect(simulateSession({ ...o, seed: 9 })).toEqual(a);
    expect(simulateSession({ ...o, seed: 10 })).not.toEqual(a);
    expect(simulateSession({ ...o })).toEqual(simulateSession({ ...o, seed: 1 }));
    const rng = createRng(0);
    const xs = Array.from({ length: 1000 }, rng);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
  });

  it('respects hz, lap time, startT and realistic speeds', () => {
    const r = simulateSessionDetailed({
      track: demo,
      laps: 2,
      hz: 10,
      lapTimeMs: 50000,
      startT: 1000,
    });
    expect(r.fixes[0]!.t).toBe(1000);
    expect(r.fixes[1]!.t - r.fixes[0]!.t).toBe(100);
    r.lapTimesMs.forEach((t) => expect(t).toBeCloseTo(50000, 3));
    expect(r.crossings).toHaveLength(3);
    const speeds = r.fixes.map((f) => f.speed as number);
    expect(Math.max(...speeds) / Math.min(...speeds)).toBeGreaterThan(1.5);
    r.sectorTimesMs.forEach((s) => expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(50000, 3));
  });

  it('lap jitter changes lap times within bounds', () => {
    const r = simulateSessionDetailed({
      track: demo,
      laps: 5,
      hz: 5,
      lapTimeMs: 48000,
      lapJitterMs: 1000,
    });
    for (const t of r.lapTimesMs) expect(Math.abs(t - 48000)).toBeLessThan(1100);
    expect(new Set(r.lapTimesMs.map((t) => Math.round(t))).size).toBeGreaterThan(1);
  });

  it('rejects invalid options', () => {
    expect(() => simulateSession({ track: demo, laps: 1, hz: 0, lapTimeMs: 1 })).toThrow();
    expect(() => simulateSession({ track: demo, laps: 1, hz: 1, lapTimeMs: 0 })).toThrow();
    expect(() => simulateSession({ track: demo, laps: -1, hz: 1, lapTimeMs: 1 })).toThrow();
  });

  it('reverses a closed outline driven the wrong way', () => {
    const outline = [...demo.outline!].reverse();
    outline.push(outline[0]!); // closed (first = last)
    const t = { ...demo, splits: [], outline };
    const r = simulateSessionDetailed({ track: t, laps: 2, hz: 25, lapTimeMs: 46000 });
    const { laps } = runEngine(t, r.fixes);
    expect(laps).toHaveLength(2);
    expect(Math.abs(laps[0]!.timeMs - r.lapTimesMs[0]!)).toBeLessThan(1);
  });

  it('outline not crossing the start line: starts at the nearest point', () => {
    const outline = demo.outline!.map((p) => ({ lat: p.lat + 0.01, lon: p.lon }));
    const t = { ...demo, splits: [demo.splits[0]!], outline };
    const r = simulateSessionDetailed({ track: t, laps: 1, hz: 5, lapTimeMs: 46000 });
    expect(r.fixes.length).toBeGreaterThan(100);
    expect(r.sectorTimesMs[0]!.some((s) => Number.isNaN(s))).toBe(true);
    expect(distanceM(r.fixes[0]!, ORIGIN)).toBeGreaterThan(900);
  });
});
