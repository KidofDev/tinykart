import {
  bearingDeg,
  distanceM,
  gateFromHeading,
  makeProjection,
  segmentIntersection,
} from '../src';
import { angleDiffDeg, hermiteCrossing, interp, normDeg, velocityOf } from '../src/geometry';
import { ORIGIN } from './helpers';

describe('projection', () => {
  it('round-trips and measures metres', () => {
    const p = makeProjection(ORIGIN);
    expect(p.fwd(ORIGIN)).toEqual([0, 0]);
    const q = { lat: 46.201, lon: 2.203 };
    const [x, y] = p.fwd(q);
    const back = p.inv(x, y);
    expect(back.lat).toBeCloseTo(q.lat, 12);
    expect(back.lon).toBeCloseTo(q.lon, 12);
    expect(Math.hypot(x, y)).toBeCloseTo(distanceM(ORIGIN, q), 0);
    expect(y).toBeCloseTo(111.195, 2); // 0.001° of latitude
  });
});

describe('segmentIntersection', () => {
  const a: [number, number] = [0, -1];
  const b: [number, number] = [0, 1];
  it('finds the crossing fractions and side', () => {
    expect(segmentIntersection([-1, 0], [3, 0], a, b)).toEqual({ u: 0.25, v: 0.5, side: 1 });
    expect(segmentIntersection([3, 0], [-1, 0], a, b)).toEqual({ u: 0.75, v: 0.5, side: -1 });
  });
  it('returns null for parallel, collinear and degenerate segments', () => {
    expect(segmentIntersection([1, -1], [1, 1], a, b)).toBeNull();
    expect(segmentIntersection([0, -3], [0, 3], a, b)).toBeNull();
    expect(segmentIntersection([1, 1], [1, 1], a, b)).toBeNull();
  });
  it('includes end points and rejects misses', () => {
    expect(segmentIntersection([0, 0], [2, 0], a, b)?.u).toBe(0);
    expect(segmentIntersection([-2, 0], [0, 0], a, b)?.u).toBe(1);
    expect(segmentIntersection([-1, 1], [1, 1], a, b)?.v).toBe(1);
    expect(segmentIntersection([-1, 1.01], [1, 1.01], a, b)).toBeNull();
    expect(segmentIntersection([1, 0], [2, 0], a, b)).toBeNull();
  });
});

describe('distance and bearing', () => {
  it('haversine', () => {
    expect(distanceM({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(111195.08, 1);
    expect(distanceM(ORIGIN, ORIGIN)).toBe(0);
  });
  it('bearings in all quadrants', () => {
    const d = 0.001;
    expect(bearingDeg(ORIGIN, { lat: ORIGIN.lat + d, lon: ORIGIN.lon })).toBeCloseTo(0, 6);
    expect(bearingDeg(ORIGIN, { lat: ORIGIN.lat, lon: ORIGIN.lon + d })).toBeCloseTo(90, 2);
    expect(bearingDeg(ORIGIN, { lat: ORIGIN.lat - d, lon: ORIGIN.lon })).toBeCloseTo(180, 6);
    expect(bearingDeg(ORIGIN, { lat: ORIGIN.lat, lon: ORIGIN.lon - d })).toBeCloseTo(270, 2);
  });
});

describe('gateFromHeading', () => {
  it('is perpendicular, centred, crossed with side +1 along the heading', () => {
    const p = makeProjection(ORIGIN);
    for (const h of [0, 45, 90, 200, 359]) {
      const g = gateFromHeading(ORIGIN, h, 10);
      expect(distanceM(g.a, g.b)).toBeCloseTo(20, 3);
      const ga = p.fwd(g.a);
      const gb = p.fwd(g.b);
      const v = velocityOf(5, h) as [number, number];
      const x = segmentIntersection([-v[0], -v[1]], v, ga, gb);
      expect(x?.side).toBe(1);
      expect(x?.v).toBeCloseTo(0.5, 9);
      expect(segmentIntersection(v, [-v[0], -v[1]], ga, gb)?.side).toBe(-1);
    }
    expect(distanceM(gateFromHeading(ORIGIN, 0).a, ORIGIN)).toBeCloseTo(15, 3);
  });
});

describe('internal helpers', () => {
  it('angles', () => {
    expect(normDeg(-10)).toBe(350);
    expect(normDeg(370)).toBe(10);
    expect(angleDiffDeg(350, 10)).toBe(20);
    expect(angleDiffDeg(10, 350)).toBe(-20);
    expect(angleDiffDeg(0, 180)).toBe(180);
    expect(angleDiffDeg(180, 0)).toBe(180);
    expect(angleDiffDeg(0, -540)).toBe(180);
    expect(velocityOf(null, 10)).toBeNull();
    expect(velocityOf(1, NaN)).toBeNull();
  });
  it('interp', () => {
    expect(interp([], [], 1)).toBeNaN();
    expect(interp([0, 1, 2], [0, 10, 20], -1)).toBe(0);
    expect(interp([0, 1, 2], [0, 10, 20], 5)).toBe(20);
    expect(interp([0, 1, 2], [0, 10, 20], 1.5)).toBe(15);
    expect(interp([0, 1, 1, 2], [0, 10, 11, 20], 1)).toBe(11);
  });
  it('hermiteCrossing recovers an accelerated crossing', () => {
    // x(t) = 10 t + 2.5 t² over 1 s, line at x = 6 → t = (−10 + √(100+60)) / 5
    const truth = (-10 + Math.sqrt(160)) / 5;
    const a: [number, number] = [6, -5];
    const b: [number, number] = [6, 5];
    const u = hermiteCrossing([0, 0], [12.5, 0], [10, 0], [15, 0], 1, a, b, 6 / 12.5);
    expect(u).toBeCloseTo(truth, 9);
    expect(hermiteCrossing([0, 0], [12.5, 0], null, [15, 0], 1, a, b, 0.48)).toBe(0.48);
    expect(hermiteCrossing([0, 0], [12.5, 0], [10, 0], [15, 0], 0, a, b, 0.48)).toBe(0.48);
    // endpoint exactly on the line
    expect(hermiteCrossing([6, 0], [12, 0], [6, 0], [6, 0], 1, a, b, 0)).toBe(0);
    expect(hermiteCrossing([0, 0], [6, 0], [6, 0], [6, 0], 1, a, b, 1)).toBe(1);
    // no bracket (absurd velocities) or far root → linear estimate
    expect(hermiteCrossing([0, 0], [3, 0], [3, 0], [3, 0], 1, a, b, 0.5)).toBe(0.5);
    const far = hermiteCrossing([0, 0], [12, 0], [-1000, 0], [0, 0], 1, a, b, 0.5);
    expect(far).toBe(0.5);
  });
});
