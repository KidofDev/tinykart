// GÉNÉRÉ par supabase/functions/_shared/sync-vendor.mjs depuis packages/timing-core/src — ne pas modifier.
/** Track detection and creation from a driven lap. */
import {
  bearingDeg,
  distanceM,
  gateFromHeading,
  interp,
  makeProjection,
  midpoint,
  segmentIntersection,
  type Vec2,
} from './geometry.ts';
import type { GpsFix, LatLon, Track } from './types.ts';

/** Minimum distance driven before the loop may close on the start line. */
const MIN_LOOP_M = 100;
const OUTLINE_STEP_M = 5;
const GATE_HALF_WIDTH_M = 15;

/** Nearest track whose start line (or outline) is within `radiusM` (default 1500 m), or null. */
export function detectTrack(pos: LatLon, tracks: readonly Track[], radiusM = 1500): Track | null {
  let best: Track | null = null;
  let bestD = Infinity;
  for (const t of tracks) {
    let d = distanceM(pos, midpoint(t.start));
    for (const p of t.outline ?? []) d = Math.min(d, distanceM(pos, p));
    if (d <= radiusM && d < bestD) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

function courseAt(fixes: readonly GpsFix[], i: number): number {
  const f = fixes[i] as GpsFix;
  if (f.heading != null && Number.isFinite(f.heading) && (f.speed ?? 0) >= 2) return f.heading;
  for (let j = i + 1; j < fixes.length; j++) {
    const g = fixes[j] as GpsFix;
    if (distanceM(f, g) >= 5) return bearingDeg(f, g);
  }
  return f.heading ?? 0;
}

/**
 * Builds a track from one driven lap. Start gate (±15 m) perpendicular to the course at
 * `startIdx` (direction +1); the lap ends where the path crosses that gate again (or at
 * the last fix); `splitCount` split lines (default 2 → sectors at thirds of the
 * distance); outline simplified to about one point every 5 m.
 * Throws when fewer than 3 fixes follow `startIdx`.
 */
export function buildTrackFromFixes(
  fixes: readonly GpsFix[],
  opts: { name: string; startIdx?: number; splitCount?: number; id: string; now: number },
): Track {
  const startIdx = Math.max(0, Math.min(fixes.length - 1, opts.startIdx ?? 0));
  if (fixes.length - startIdx < 3) throw new Error('buildTrackFromFixes: not enough fixes');
  const f0 = fixes[startIdx] as GpsFix;
  const start = gateFromHeading(f0, courseAt(fixes, startIdx), GATE_HALF_WIDTH_M);
  const proj = makeProjection(f0);
  const ga = proj.fwd(start.a);
  const gb = proj.fwd(start.b);

  const xs: number[] = [0];
  const ys: number[] = [0];
  const ds: number[] = [0];
  let prev: Vec2 = [0, 0];
  for (let i = startIdx + 1; i < fixes.length; i++) {
    const p = proj.fwd(fixes[i] as GpsFix);
    const seg = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    const d = (ds[ds.length - 1] as number) + seg;
    const x = d > MIN_LOOP_M ? segmentIntersection(prev, p, ga, gb) : null;
    if (x && x.side === 1) {
      xs.push(prev[0] + x.u * (p[0] - prev[0]));
      ys.push(prev[1] + x.u * (p[1] - prev[1]));
      ds.push((ds[ds.length - 1] as number) + seg * x.u);
      break;
    }
    xs.push(p[0]);
    ys.push(p[1]);
    ds.push(d);
    prev = p;
  }
  const total = ds[ds.length - 1] as number;

  const nSplits = Math.max(0, Math.floor(opts.splitCount ?? 2));
  const splits = [];
  for (let k = 1; k <= nSplits && total > 0; k++) {
    const d = (total * k) / (nSplits + 1);
    const c = proj.inv(interp(ds, xs, d), interp(ds, ys, d));
    const a = proj.inv(interp(ds, xs, d - 5), interp(ds, ys, d - 5));
    const b = proj.inv(interp(ds, xs, d + 5), interp(ds, ys, d + 5));
    splits.push(gateFromHeading(c, bearingDeg(a, b), GATE_HALF_WIDTH_M));
  }

  const outline: LatLon[] = [];
  let lastD = -Infinity;
  for (let i = 0; i < ds.length; i++) {
    const d = ds[i] as number;
    if (d - lastD >= OUTLINE_STEP_M || i === ds.length - 1) {
      outline.push(proj.inv(xs[i] as number, ys[i] as number));
      lastD = d;
    }
  }

  return {
    id: opts.id,
    name: opts.name,
    country: null,
    city: null,
    start,
    direction: 1,
    splits,
    outline,
    lengthM: Math.round(total * 10) / 10,
    source: 'user',
    createdAt: opts.now,
    updatedAt: opts.now,
  };
}
