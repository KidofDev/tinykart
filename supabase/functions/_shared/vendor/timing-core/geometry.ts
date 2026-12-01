// GÉNÉRÉ par supabase/functions/_shared/sync-vendor.mjs depuis packages/timing-core/src — ne pas modifier.
/**
 * Geometry helpers. Everything timing-related runs in a local equirectangular
 * projection (x = metres east, y = metres north) centred on the start line,
 * which is accurate to well under a millimetre per metre at circuit scale (< 2 km).
 */
import type { Gate, LatLon } from './types.ts';

/** Mean Earth radius (IUGG), metres. */
export const EARTH_RADIUS_M = 6371008.8;
export const D2R = Math.PI / 180;

export type Vec2 = [number, number];

export interface Projection {
  fwd(p: LatLon): [number, number];
  inv(x: number, y: number): LatLon;
}

/** Local equirectangular projection centred on `origin` (metres). */
export function makeProjection(origin: LatLon): Projection {
  const lat0 = origin.lat;
  const lon0 = origin.lon;
  const ky = D2R * EARTH_RADIUS_M;
  const kx = ky * Math.cos(lat0 * D2R);
  return {
    fwd: (p) => [(p.lon - lon0) * kx, (p.lat - lat0) * ky],
    inv: (x, y) => ({ lat: lat0 + y / ky, lon: lon0 + x / kx }),
  };
}

/**
 * Intersection of segment p1→p2 with a→b in projected metres.
 * `u` = fraction along p1→p2, `v` = fraction along a→b (both inclusive 0..1),
 * `side` = sign of the cross product (p2−p1) × (b−a): it tells the crossing direction.
 * Parallel or degenerate segments return null.
 */
export function segmentIntersection(
  p1: [number, number],
  p2: [number, number],
  a: [number, number],
  b: [number, number],
): { u: number; v: number; side: -1 | 1 } | null {
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-9) return null;
  const wx = a[0] - p1[0];
  const wy = a[1] - p1[1];
  const u = (wx * ey - wy * ex) / den;
  const v = (wx * dy - wy * dx) / den;
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  return { u, v, side: den > 0 ? 1 : -1 };
}

/** Great-circle (haversine) distance in metres. */
export function distanceM(a: LatLon, b: LatLon): number {
  const dLat = (b.lat - a.lat) * D2R;
  const dLon = (b.lon - a.lon) * D2R;
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLon / 2);
  const h = s1 * s1 + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * s2 * s2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial great-circle bearing from `a` to `b`, degrees 0..360 clockwise from north. */
export function bearingDeg(a: LatLon, b: LatLon): number {
  const la1 = a.lat * D2R;
  const la2 = b.lat * D2R;
  const dLon = (b.lon - a.lon) * D2R;
  const y = Math.sin(dLon) * Math.cos(la2);
  const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dLon);
  return normDeg(Math.atan2(y, x) / D2R);
}

/**
 * Gate of `halfWidthM` (default 15 m) each side, perpendicular to `headingDeg`, centred
 * on `c`. Driving along `headingDeg` crosses it with `side === +1`.
 */
export function gateFromHeading(c: LatLon, headingDeg: number, halfWidthM = 15): Gate {
  const p = makeProjection(c);
  const hx = Math.sin(headingDeg * D2R);
  const hy = Math.cos(headingDeg * D2R);
  // unit vector pointing to the left of the heading
  const ex = -hy;
  const ey = hx;
  return {
    a: p.inv(-ex * halfWidthM, -ey * halfWidthM),
    b: p.inv(ex * halfWidthM, ey * halfWidthM),
  };
}

// ---------------------------------------------------------------- internal helpers

/** Normalises an angle to [0, 360). */
export function normDeg(deg: number): number {
  const r = deg % 360;
  return r < 0 ? r + 360 : r;
}

/** Signed smallest difference b − a in degrees, in (−180, 180]. */
export function angleDiffDeg(a: number, b: number): number {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

/** Velocity vector (m/s, east/north) from speed and heading, or null if unknown. */
export function velocityOf(speed: number | null, heading: number | null): Vec2 | null {
  if (speed == null || heading == null || !Number.isFinite(speed) || !Number.isFinite(heading)) {
    return null;
  }
  return [speed * Math.sin(heading * D2R), speed * Math.cos(heading * D2R)];
}

export function midpoint(g: Gate): LatLon {
  return { lat: (g.a.lat + g.b.lat) / 2, lon: (g.a.lon + g.b.lon) / 2 };
}

/**
 * Refines the crossing fraction of p0→p1 through the infinite line a→b using a cubic
 * Hermite curve built from the end velocities (`v0`, `v1` in m/s over `dt` s). The
 * GPS Doppler velocity is far more accurate than the position, so this recovers the
 * true crossing even when the kart accelerates between two 1 Hz fixes. Falls back to
 * `uLinear` when the velocities are unknown or the cubic does not bracket a root.
 */
export function hermiteCrossing(
  p0: Vec2,
  p1: Vec2,
  v0: Vec2 | null,
  v1: Vec2 | null,
  dt: number,
  a: Vec2,
  b: Vec2,
  uLinear: number,
): number {
  if (!v0 || !v1 || !(dt > 0)) return uLinear;
  // unit normal of the gate line
  let nx = -(b[1] - a[1]);
  let ny = b[0] - a[0];
  const nl = Math.hypot(nx, ny);
  nx /= nl;
  ny /= nl;
  const f = (s: number): number => {
    const s2 = s * s;
    const s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1;
    const h10 = s3 - 2 * s2 + s;
    const h01 = -2 * s3 + 3 * s2;
    const h11 = s3 - s2;
    const x = h00 * p0[0] + h10 * v0[0] * dt + h01 * p1[0] + h11 * v1[0] * dt;
    const y = h00 * p0[1] + h10 * v0[1] * dt + h01 * p1[1] + h11 * v1[1] * dt;
    return nx * (x - a[0]) + ny * (y - a[1]);
  };
  let lo = 0;
  let hi = 1;
  let flo = f(lo);
  const fhi = f(hi);
  if (flo === 0) return 0;
  if (fhi === 0) return 1;
  if (flo * fhi > 0) return uLinear;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (fm * flo > 0) {
      lo = mid;
      flo = fm;
    } else {
      hi = mid;
    }
  }
  const u = (lo + hi) / 2;
  // a wild velocity (bad heading) could pick another root: keep the linear estimate then
  return Math.abs(u - uLinear) <= 0.35 ? u : uLinear;
}

/** Linear interpolation of y at x on parallel non-decreasing arrays (binary search). */
export function interp(xs: ArrayLike<number>, ys: ArrayLike<number>, x: number): number {
  const n = xs.length;
  if (n === 0) return NaN;
  if (x <= (xs[0] as number)) return ys[0] as number;
  if (x >= (xs[n - 1] as number)) return ys[n - 1] as number;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((xs[mid] as number) <= x) lo = mid;
    else hi = mid;
  }
  const x0 = xs[lo] as number;
  const x1 = xs[hi] as number;
  const y0 = ys[lo] as number;
  const y1 = ys[hi] as number;
  const span = x1 - x0;
  return span <= 0 ? y0 : y0 + ((y1 - y0) * (x - x0)) / span;
}
