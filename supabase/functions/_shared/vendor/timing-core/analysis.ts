// GÉNÉRÉ par supabase/functions/_shared/sync-vendor.mjs depuis packages/timing-core/src — ne pas modifier.
/** Post-session analysis: traces, comparisons, sectors, consistency, accelerations. */
import { angleDiffDeg, bearingDeg, D2R, interp, makeProjection } from './geometry.ts';
import type { GpsFix, ImuSample, Lap, SessionSummary, TracePoint } from './types.ts';

export const G = 9.80665;
/** Laps slower than this × best are out/in laps or incidents (consistency, coach). */
const SLOW_LAP_FACTOR = 1.07;
/** CV at which the consistency score reaches 0. */
const CV_ZERO = 0.05;
/** Half-width of the moving average applied to GPS accelerations. */
const ACC_SMOOTH_MS = 250;
/** Below this speed the heading is meaningless: lateral G forced to 0. */
const MIN_TURN_SPEED = 2;

/** Best time of each sector over valid laps (null when no valid lap has it). */
export function bestSectors(laps: readonly Lap[]): (number | null)[] {
  let n = 0;
  for (const l of laps) n = Math.max(n, l.sectorMs.length);
  const out: (number | null)[] = new Array<number | null>(n).fill(null);
  for (const l of laps) {
    if (!l.valid) continue;
    l.sectorMs.forEach((s, k) => {
      const cur = out[k] ?? null;
      if (s != null && (cur == null || s < cur)) out[k] = s;
    });
  }
  return out;
}

/** Sum of best sectors over valid laps, null until every sector has a time. */
export function theoreticalBest(laps: readonly Lap[]): number | null {
  const b = bestSectors(laps);
  if (b.length === 0) return null;
  let sum = 0;
  for (const s of b) {
    if (s == null) return null;
    sum += s;
  }
  return sum;
}

function representativeLaps(laps: readonly Lap[]): Lap[] {
  const valid = laps.filter((l) => l.valid);
  if (valid.length === 0) return [];
  const best = Math.min(...valid.map((l) => l.timeMs));
  return valid.filter((l) => l.timeMs <= best * SLOW_LAP_FACTOR);
}

/**
 * 0..100 = 100 · (1 − clamp(CV / 0.05)) where CV is the coefficient of variation
 * (population std / mean) of valid laps within 107 % of the best. Null with < 2 such laps.
 */
export function consistencyScore(laps: readonly Lap[]): number | null {
  const rep = representativeLaps(laps);
  if (rep.length < 2) return null;
  const times = rep.map((l) => l.timeMs);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const variance = times.reduce((a, b) => a + (b - mean) ** 2, 0) / times.length;
  const cv = Math.sqrt(variance) / mean;
  const x = Math.min(1, Math.max(0, cv / CV_ZERO));
  return 100 * (1 - x);
}

/**
 * Coach mode: for each sector, average time lost vs the best sector over valid laps
 * within 107 % of the best lap, sorted worst first.
 */
export function sectorLosses(
  laps: readonly Lap[],
): { sectorIndex: number; avgLossMs: number; bestMs: number }[] {
  const rep = representativeLaps(laps);
  const best = bestSectors(rep);
  const out: { sectorIndex: number; avgLossMs: number; bestMs: number }[] = [];
  best.forEach((b, k) => {
    if (b == null) return;
    let sum = 0;
    let n = 0;
    for (const l of rep) {
      const s = l.sectorMs[k];
      if (s != null) {
        sum += s - b;
        n++;
      }
    }
    out.push({ sectorIndex: k, avgLossMs: sum / n, bestMs: b });
  });
  return out.sort((a, b) => b.avgLossMs - a.avgLossMs || a.sectorIndex - b.sectorIndex);
}

/** Speed of each fix: measured, or derived from the neighbouring positions. */
function speedsOf(fixes: readonly GpsFix[]): number[] {
  const n = fixes.length;
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const f = fixes[i] as GpsFix;
    if (f.speed != null && Number.isFinite(f.speed)) {
      out[i] = f.speed;
      continue;
    }
    const a = fixes[Math.max(0, i - 1)] as GpsFix;
    const b = fixes[Math.min(n - 1, i + 1)] as GpsFix;
    const dt = (b.t - a.t) / 1000;
    out[i] = dt > 0 ? chord(a, b) / dt : 0;
  }
  return out;
}

function chord(a: GpsFix, b: GpsFix): number {
  const p = makeProjection(a).fwd(b);
  return Math.hypot(p[0], p[1]);
}

/** Heading of each fix: measured, or the course between the neighbouring fixes. */
function headingsOf(fixes: readonly GpsFix[]): (number | null)[] {
  const n = fixes.length;
  return fixes.map((f, i) => {
    if (f.heading != null && Number.isFinite(f.heading)) return f.heading;
    const a = fixes[Math.max(0, i - 1)] as GpsFix;
    const b = fixes[Math.min(n - 1, i + 1)] as GpsFix;
    return a !== b && chord(a, b) > 0.3 ? bearingDeg(a, b) : null;
  });
}

/** Centred moving average over ±`halfMs` (O(n), two pointers). */
function smoothByTime(ts: readonly number[], ys: readonly number[], halfMs: number): number[] {
  const n = ts.length;
  const out = new Array<number>(n);
  let lo = 0;
  let hi = 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const t = ts[i] as number;
    while (hi < n && (ts[hi] as number) <= t + halfMs) sum += ys[hi++] as number;
    while ((ts[lo] as number) < t - halfMs) sum -= ys[lo++] as number;
    out[i] = sum / (hi - lo);
  }
  return out;
}

/**
 * GPS-derived accelerations in G, one per fix. lonG = dv/dt (positive = accelerating),
 * latG = v·ω with ω the heading rate (positive = turning right / clockwise). Central
 * differences, then a ±250 ms moving average.
 */
export function gpsAccelerations(
  fixes: readonly GpsFix[],
): { t: number; latG: number; lonG: number }[] {
  const n = fixes.length;
  if (n === 0) return [];
  const v = speedsOf(fixes);
  const h = headingsOf(fixes);
  const ts = fixes.map((f) => f.t);
  const lat = new Array<number>(n);
  const lon = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(n - 1, i + 1);
    const dt = ((ts[i1] as number) - (ts[i0] as number)) / 1000;
    if (!(dt > 0)) {
      lat[i] = 0;
      lon[i] = 0;
      continue;
    }
    lon[i] = ((v[i1] as number) - (v[i0] as number)) / dt / G;
    const h0 = h[i0] ?? null;
    const h1 = h[i1] ?? null;
    const vi = v[i] as number;
    lat[i] =
      h0 != null && h1 != null && vi >= MIN_TURN_SPEED
        ? (vi * ((angleDiffDeg(h0, h1) * D2R) / dt)) / G
        : 0;
  }
  const latS = smoothByTime(ts, lat, ACC_SMOOTH_MS);
  const lonS = smoothByTime(ts, lon, ACC_SMOOTH_MS);
  return ts.map((t, i) => ({ t, latG: latS[i] as number, lonG: lonS[i] as number }));
}

/**
 * Resamples a lap every `stepM` metres (default 2 m) from the start crossing (d = 0,
 * t = 0) to the finish crossing. Distance integrates the Doppler speed when available
 * (chord length otherwise). G forces come from the IMU when samples cover the lap
 * (box frame: x forward → lonG = ax, y right → latG = ay), else from the GPS.
 */
export function lapTrace(
  fixes: readonly GpsFix[],
  lap: Lap,
  opts?: { stepM?: number; imu?: readonly ImuSample[] },
): TracePoint[] {
  const stepM = opts?.stepM && opts.stepM > 0 ? opts.stepM : 2;
  const s = Math.max(0, lap.fixRange[0]);
  const e = Math.min(fixes.length - 1, lap.fixRange[1]);
  if (e - s < 1) return [];
  const fx = fixes.slice(s, e + 1);
  const n = fx.length;
  const ts = fx.map((f) => f.t);
  const v = speedsOf(fx);
  const proj = makeProjection(fx[0] as GpsFix);
  const ds = new Array<number>(n);
  ds[0] = 0;
  let prevP = proj.fwd(fx[0] as GpsFix);
  for (let i = 1; i < n; i++) {
    const f = fx[i] as GpsFix;
    const g = fx[i - 1] as GpsFix;
    const p = proj.fwd(f);
    const dt = ((ts[i] as number) - (ts[i - 1] as number)) / 1000;
    const step =
      f.speed != null && g.speed != null
        ? ((f.speed + g.speed) / 2) * dt
        : Math.hypot(p[0] - prevP[0], p[1] - prevP[1]);
    ds[i] = (ds[i - 1] as number) + step;
    prevP = p;
  }
  const d0 = interp(ts, ds, lap.startT);
  const d1 = interp(ts, ds, lap.endT);
  const total = d1 - d0;
  if (!(total > 0)) return [];

  let gT: number[];
  let gLat: number[];
  let gLon: number[];
  const imu = (opts?.imu ?? []).filter((m) => m.t >= lap.startT - 500 && m.t <= lap.endT + 500);
  if (imu.length >= 2) {
    gT = imu.map((m) => m.t);
    gLat = imu.map((m) => m.ay);
    gLon = imu.map((m) => m.ax);
  } else {
    const acc = gpsAccelerations(fx);
    gT = acc.map((a) => a.t);
    gLat = acc.map((a) => a.latG);
    gLon = acc.map((a) => a.lonG);
  }
  const lats = fx.map((f) => f.lat);
  const lons = fx.map((f) => f.lon);

  const out: TracePoint[] = [];
  const count = Math.floor(total / stepM + 1e-9);
  for (let k = 0; k <= count + 1; k++) {
    const d = k <= count ? k * stepM : total;
    if (k === count + 1 && total - count * stepM < 1e-6) break;
    const tAbs = interp(ds, ts, d0 + d);
    out.push({
      d,
      t: tAbs - lap.startT,
      speed: interp(ts, v, tAbs),
      lat: interp(ts, lats, tAbs),
      lon: interp(ts, lons, tAbs),
      latG: interp(gT, gLat, tAbs),
      lonG: interp(gT, gLon, tAbs),
    });
  }
  return out;
}

/**
 * Time delta of `cmp` vs `ref` at each point of `ref` (negative = cmp faster). The
 * distance of `cmp` is scaled to the length of `ref` so that different lines compare.
 */
export function compareTraces(
  ref: readonly TracePoint[],
  cmp: readonly TracePoint[],
): { d: number; deltaMs: number }[] {
  if (ref.length < 2 || cmp.length < 2) return [];
  const refLen = (ref[ref.length - 1] as TracePoint).d;
  const cmpLen = (cmp[cmp.length - 1] as TracePoint).d;
  if (!(refLen > 0) || !(cmpLen > 0)) return [];
  const k = cmpLen / refLen;
  const cd = cmp.map((p) => p.d);
  const ct = cmp.map((p) => p.t);
  return ref.map((p) => ({ d: p.d, deltaMs: interp(cd, ct, p.d * k) - p.t }));
}

export function summarizeSession(
  input: Omit<SessionSummary, 'lapCount' | 'bestLapMs' | 'theoreticalBestMs' | 'consistency'> & {
    laps: readonly Lap[];
  },
): SessionSummary {
  const { laps, ...rest } = input;
  const valid = laps.filter((l) => l.valid);
  return {
    ...rest,
    lapCount: laps.length,
    bestLapMs: valid.length ? Math.min(...valid.map((l) => l.timeMs)) : null,
    theoreticalBestMs: theoreticalBest(laps),
    consistency: consistencyScore(laps),
  };
}
