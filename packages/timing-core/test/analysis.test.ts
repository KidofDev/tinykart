import {
  bestSectors,
  compareTraces,
  consistencyScore,
  gpsAccelerations,
  lapTrace,
  sectorLosses,
  summarizeSession,
  theoreticalBest,
  type GpsFix,
  type ImuSample,
  type Lap,
} from '../src';
import { demo, ORIGIN, runEngine, sim } from './helpers';

function lap(n: number, timeMs: number, sectorMs: (number | null)[], valid = true): Lap {
  return {
    n,
    startT: 0,
    endT: timeMs,
    timeMs,
    distanceM: 1000,
    sectorMs,
    maxSpeed: 30,
    minSpeed: 10,
    valid,
    fixRange: [0, 1],
  };
}

describe('sectors', () => {
  const laps = [
    lap(1, 60000, [20000, 20000, 20000]),
    lap(2, 59000, [19500, 20500, 19000]),
    lap(3, 50000, [10000, 20000, 20000], false),
    lap(4, 61000, [21000, null, null]),
  ];
  it('bestSectors / theoreticalBest over valid laps', () => {
    expect(bestSectors(laps)).toEqual([19500, 20000, 19000]);
    expect(theoreticalBest(laps)).toBe(58500);
    expect(bestSectors([])).toEqual([]);
    expect(theoreticalBest([])).toBeNull();
    expect(theoreticalBest([lap(1, 1, [1, null])])).toBeNull();
  });
  it('sectorLosses sorted worst first, out-laps excluded', () => {
    const l = sectorLosses([...laps, lap(5, 90000, [50000, 20000, 20000])]);
    expect(l.map((x) => x.sectorIndex)).toEqual([0, 2, 1]);
    expect(l[0]).toEqual({ sectorIndex: 0, avgLossMs: (500 + 0 + 1500) / 3, bestMs: 19500 });
    expect(l[1]!.avgLossMs).toBeCloseTo(500, 6);
    expect(l[2]!.avgLossMs).toBeCloseTo(250, 6);
    expect(sectorLosses([])).toEqual([]);
    const tie = sectorLosses([lap(1, 2, [1, 1]), lap(2, 2, [1, 1])]);
    expect(tie.map((x) => x.sectorIndex)).toEqual([0, 1]);
  });
});

describe('consistencyScore', () => {
  it('follows 100·(1 − clamp(CV/0.05))', () => {
    expect(consistencyScore([lap(1, 60000, [60000]), lap(2, 60000, [60000])])).toBe(100);
    const s = consistencyScore([lap(1, 59000, [1]), lap(2, 61000, [1])])!;
    // mean 60000, std 1000 → CV 1/60
    expect(s).toBeCloseTo(100 * (1 - 1 / 60 / 0.05), 9);
    // laps > 107 % of best excluded, invalid ignored
    expect(
      consistencyScore([
        lap(1, 60000, [1]),
        lap(2, 60000, [1]),
        lap(3, 70000, [1]),
        lap(4, 1000, [1], false),
      ]),
    ).toBe(100);
    // CV = 2000 / 62000
    expect(consistencyScore([lap(1, 60000, [1]), lap(2, 64000, [1])])).toBeCloseTo(
      100 * (1 - 2000 / 62000 / 0.05),
      9,
    );
    expect(consistencyScore([lap(1, 60000, [1])])).toBeNull();
    expect(consistencyScore([])).toBeNull();
  });
});

describe('summarizeSession', () => {
  it('aggregates laps', () => {
    const laps = [
      lap(1, 60000, [30000, 30000]),
      lap(2, 59000, [29000, 30000]),
      lap(3, 1, [1, 1], false),
    ];
    const s = summarizeSession({
      id: 's',
      trackId: 't',
      startedAt: 1,
      endedAt: 2,
      source: 'kartbox',
      setup: { notes: 'x' },
      laps,
    });
    expect(s).toMatchObject({ id: 's', lapCount: 3, bestLapMs: 59000, theoreticalBestMs: 59000 });
    expect(s.consistency).toBeGreaterThan(0);
    expect('laps' in s).toBe(false);
    const empty = summarizeSession({
      id: 'e',
      trackId: null,
      startedAt: 0,
      endedAt: null,
      source: 'phone',
      setup: {},
      laps: [],
    });
    expect(empty).toMatchObject({
      lapCount: 0,
      bestLapMs: null,
      theoreticalBestMs: null,
      consistency: null,
    });
  });
});

/** Constant-speed circle: radius r (m), speed v (m/s), clockwise, at hz. */
function circle(r: number, v: number, hz: number, seconds: number, withVel = true): GpsFix[] {
  const out: GpsFix[] = [];
  const ky = 111195.08;
  const kx = ky * Math.cos((ORIGIN.lat * Math.PI) / 180);
  for (let k = 0; k <= seconds * hz; k++) {
    const t = (k * 1000) / hz;
    const th = (v / r) * (t / 1000); // clockwise angle from north
    const x = r * Math.sin(th);
    const y = r * Math.cos(th);
    out.push({
      t,
      lat: ORIGIN.lat + y / ky,
      lon: ORIGIN.lon + x / kx,
      speed: withVel ? v : null,
      heading: withVel ? ((th * 180) / Math.PI + 90) % 360 : null,
      hAcc: 0.5,
      source: 'replay',
    });
  }
  return out;
}

describe('gpsAccelerations', () => {
  it('lateral G = v²/r on a circle (clockwise = positive), lonG ≈ 0', () => {
    for (const withVel of [true, false]) {
      const acc = gpsAccelerations(circle(30, 15, 25, 10, withVel));
      const mid = acc.slice(50, -50);
      const expected = (15 * 15) / 30 / 9.80665;
      for (const a of mid) {
        expect(a.latG).toBeCloseTo(expected, 1);
        expect(Math.abs(a.lonG)).toBeLessThan(0.05);
      }
    }
  });
  it('longitudinal G = dv/dt', () => {
    const fixes: GpsFix[] = [];
    for (let k = 0; k <= 100; k++) {
      const t = k * 0.04;
      fixes.push({
        t: t * 1000,
        lat: ORIGIN.lat + (5 * t + 1 * t * t) / 111195.08,
        lon: ORIGIN.lon,
        speed: 5 + 2 * t,
        heading: 0,
        hAcc: 1,
        source: 'replay',
      });
    }
    const acc = gpsAccelerations(fixes);
    expect(acc[50]!.lonG).toBeCloseTo(2 / 9.80665, 6);
    expect(acc[50]!.latG).toBeCloseTo(0, 6);
  });
  it('edge cases: empty, duplicate times, slow speed', () => {
    expect(gpsAccelerations([])).toEqual([]);
    const f: GpsFix = {
      t: 0,
      lat: ORIGIN.lat,
      lon: ORIGIN.lon,
      speed: 0,
      heading: null,
      hAcc: 1,
      source: 'phone',
    };
    const a = gpsAccelerations([f, { ...f }]);
    expect(a.map((x) => [x.latG, x.lonG])).toEqual([
      [0, 0],
      [0, 0],
    ]);
    const single = gpsAccelerations([{ ...f, speed: null }]);
    expect(single[0]).toEqual({ t: 0, latG: 0, lonG: 0 });
  });
});

describe('lapTrace and compareTraces', () => {
  const r = sim({ laps: 3, hz: 25, lapJitterMs: 1000, seed: 5 });
  const { laps, engine } = runEngine(demo, r.fixes);
  const fixes = engine.getFixes();

  it('resamples every stepM from 0 to the lap length', () => {
    const tr = lapTrace(fixes, laps[0]!, { stepM: 5 });
    expect(tr[0]!.d).toBe(0);
    expect(Math.abs(tr[0]!.t)).toBeLessThan(1);
    expect(tr[1]!.d).toBe(5);
    const last = tr[tr.length - 1]!;
    expect(Math.abs(last.d - laps[0]!.distanceM)).toBeLessThan(3);
    expect(Math.abs(last.t - laps[0]!.timeMs)).toBeLessThan(2);
    for (const p of tr) {
      expect(p.speed).toBeGreaterThan(0);
      expect(Number.isFinite(p.latG!)).toBe(true);
      expect(Number.isFinite(p.lonG!)).toBe(true);
    }
    expect(Math.max(...tr.map((p) => Math.abs(p.latG!)))).toBeGreaterThan(0.5);
    expect(lapTrace(fixes, laps[0]!).length).toBeGreaterThan(tr.length * 2);
  });

  it('uses the IMU when it covers the lap', () => {
    const l = laps[0]!;
    const imu: ImuSample[] = [];
    for (let t = l.startT - 100; t <= l.endT + 100; t += 10)
      imu.push({ t, ax: 0.3, ay: -0.7, az: 1 });
    const tr = lapTrace(fixes, l, { imu, stepM: 10 });
    expect(tr.every((p) => p.latG === -0.7 && p.lonG === 0.3)).toBe(true);
  });

  it('degenerate laps give empty traces', () => {
    expect(lapTrace(fixes, { ...laps[0]!, fixRange: [5, 5] })).toEqual([]);
    expect(lapTrace(fixes, { ...laps[0]!, endT: laps[0]!.startT })).toEqual([]);
    const still = fixes
      .slice(0, 3)
      .map((f) => ({ ...f, speed: 0, lat: ORIGIN.lat, lon: ORIGIN.lon }));
    expect(
      lapTrace(still, { ...laps[0]!, fixRange: [0, 2], startT: still[0]!.t, endT: still[2]!.t }),
    ).toEqual([]);
  });

  it('works without Doppler speed', () => {
    const noVel = fixes.map((f) => ({ ...f, speed: null, heading: null }));
    const tr = lapTrace(noVel, laps[0]!, { stepM: 5 });
    expect(Math.abs(tr[tr.length - 1]!.d - laps[0]!.distanceM)).toBeLessThan(10);
  });

  it('compareTraces: delta at the end = lap time difference', () => {
    const a = lapTrace(fixes, laps[0]!);
    const b = lapTrace(fixes, laps[1]!);
    const cmp = compareTraces(a, b);
    expect(cmp).toHaveLength(a.length);
    expect(cmp[0]!.deltaMs).toBeCloseTo(b[0]!.t - a[0]!.t, 6);
    expect(cmp[cmp.length - 1]!.deltaMs).toBeCloseTo(laps[1]!.timeMs - laps[0]!.timeMs, -1);
    expect(compareTraces(a, a).every((p) => Math.abs(p.deltaMs) < 1e-6)).toBe(true);
    expect(compareTraces([], b)).toEqual([]);
    const zero = [
      { ...a[0]!, d: 0 },
      { ...a[0]!, d: 0 },
    ];
    expect(compareTraces(zero, b)).toEqual([]);
  });
});
