// GÉNÉRÉ par supabase/functions/_shared/sync-vendor.mjs depuis packages/timing-core/src — ne pas modifier.
/**
 * Deterministic session simulator (tests, fixtures, in-app simulator mode).
 *
 * The kart follows a smooth closed path (Catmull-Rom through `track.outline`, or an
 * oval through the start line), with a physical speed profile: cornering limited by
 * lateral grip, acceleration / braking limits, top speed, then scaled so that one lap
 * takes exactly `lapTimeMs`. Between two path points the motion has constant
 * acceleration, so position, speed and heading of every fix are exact and the true
 * line-crossing times are known (see `simulateSessionDetailed`).
 */
import {
  D2R,
  gateFromHeading,
  makeProjection,
  midpoint,
  normDeg,
  segmentIntersection,
  type Projection,
  type Vec2,
} from './geometry.ts';
import type { Gate, GpsFix, LatLon, Track } from './types.ts';

export interface SimulateOptions {
  track: Track;
  laps: number;
  hz: number;
  lapTimeMs: number;
  /** σ of the white Gaussian position noise per axis, metres (default 0). */
  noiseM?: number;
  seed?: number;
  startT?: number;
}

export interface SimulatedSession {
  fixes: GpsFix[];
  /** True start-line crossing times (laps + 1 values). */
  crossings: number[];
  /** True lap times, ms. */
  lapTimesMs: number[];
  /** True sector times per lap (splits.length + 1 values each). */
  sectorTimesMs: number[][];
  /** Length of one lap along the simulated path, m. */
  lapLengthM: number;
}

const G = 9.80665;
const LAT_G = 1.5;
const ACCEL = 3.5;
const BRAKE = 9;
const VMAX = 32;
const VMIN = 4;
const PATH_STEP_M = 1;

/** Small fast seeded PRNG (mulberry32). */
export function createRng(seed: number): () => number {
  let a = seed >>> 0 || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number): number {
  let u = 0;
  while (u <= 1e-12) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

interface Path {
  xs: number[];
  ys: number[];
  /** arc length at each point; segment i goes from point i to point (i+1) % n */
  ss: number[];
  /** length of segment i */
  seg: number[];
  /** heading of segment i, degrees */
  hdg: number[];
  length: number;
}

function catmullRom(ctrl: Vec2[]): Vec2[] {
  const n = ctrl.length;
  const out: Vec2[] = [];
  const at = (i: number): Vec2 => ctrl[((i % n) + n) % n] as Vec2;
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const steps = Math.max(4, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.5));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const c = (a: number, b: number, cc: number, d: number): number =>
        0.5 *
        (2 * b +
          (-a + cc) * t +
          (2 * a - 5 * b + 4 * cc - d) * t2 +
          (-a + 3 * b - 3 * cc + d) * t3);
      out.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

/** Uniform resampling of a closed polyline every `step` metres. */
function resampleClosed(pts: Vec2[], step: number): Vec2[] {
  const n = pts.length;
  const cum: number[] = [0];
  for (let i = 0; i < n; i++) {
    const a = pts[i] as Vec2;
    const b = pts[(i + 1) % n] as Vec2;
    cum.push((cum[i] as number) + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[n] as number;
  const m = Math.max(8, Math.round(total / step));
  const out: Vec2[] = [];
  let j = 0;
  for (let k = 0; k < m; k++) {
    const s = (k * total) / m;
    while ((cum[j + 1] as number) < s) j++;
    const a = pts[j] as Vec2;
    const b = pts[(j + 1) % n] as Vec2;
    const span = (cum[j + 1] as number) - (cum[j] as number);
    const f = span > 0 ? (s - (cum[j] as number)) / span : 0;
    out.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]);
  }
  return out;
}

function buildPath(pts: Vec2[]): Path {
  const n = pts.length;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const ss: number[] = [];
  const seg: number[] = [];
  const hdg: number[] = [];
  let s = 0;
  for (let i = 0; i < n; i++) {
    const dx = (xs[(i + 1) % n] as number) - (xs[i] as number);
    const dy = (ys[(i + 1) % n] as number) - (ys[i] as number);
    ss.push(s);
    const l = Math.hypot(dx, dy);
    seg.push(l);
    hdg.push(normDeg(Math.atan2(dx, dy) / D2R));
    s += l;
  }
  return { xs, ys, ss, seg, hdg, length: s };
}

/** Oval of perimeter ≈ `perimeter` whose straight goes through the origin, crossing `gate` on `side`. */
function ovalThrough(gate: [Vec2, Vec2], side: 1 | -1, perimeter: number): Vec2[] {
  let ex = gate[1][0] - gate[0][0];
  let ey = gate[1][1] - gate[0][1];
  const l = Math.hypot(ex, ey) || 1;
  ex /= l;
  ey /= l;
  // driving direction d with sign(d × e) = side
  const dx = side * ey;
  const dy = side * -ex;
  const nx = -dy; // left of d
  const ny = dx;
  const r = perimeter * 0.12;
  const half = (perimeter - 2 * Math.PI * r) / 4;
  const pts: Vec2[] = [];
  const add = (along: number, lateral: number): void => {
    pts.push([dx * along + nx * lateral, dy * along + ny * lateral]);
  };
  for (let a = -half; a < half; a += 5) add(a, 0);
  for (let k = 0; k < 24; k++) {
    const th = (Math.PI * k) / 24;
    add(half + r * Math.sin(th), r - r * Math.cos(th));
  }
  for (let a = half; a > -half; a -= 5) add(a, 2 * r);
  for (let k = 0; k < 24; k++) {
    const th = (Math.PI * k) / 24;
    add(-half - r * Math.sin(th), r + r * Math.cos(th));
  }
  return pts;
}

function speedProfile(path: Path): number[] {
  const n = path.xs.length;
  const k = 3;
  const curv = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const a = path.hdg[(i - k + n) % n] as number;
    const b = path.hdg[(i + k - 1) % n] as number;
    let d = (b - a) % 360;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    curv[i] = Math.abs(d * D2R) / (2 * k * PATH_STEP_M);
  }
  const v = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = -4; j <= 4; j++) c += curv[(i + j + n) % n] as number;
    c /= 9;
    v[i] = Math.max(VMIN, Math.min(VMAX, c > 1e-6 ? Math.sqrt((LAT_G * G) / c) : VMAX));
  }
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const lim = Math.sqrt((v[i] as number) ** 2 + 2 * ACCEL * (path.seg[i] as number));
      if ((v[j] as number) > lim) v[j] = lim;
    }
    for (let i = n - 1; i >= 0; i--) {
      const j = (i + 1) % n;
      const lim = Math.sqrt((v[j] as number) ** 2 + 2 * BRAKE * (path.seg[i] as number));
      if ((v[i] as number) > lim) v[i] = lim;
    }
  }
  return v;
}

function firstCrossing(
  path: Path,
  a: Vec2,
  b: Vec2,
): { i: number; u: number; side: 1 | -1 } | null {
  const n = path.xs.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x = segmentIntersection(
      [path.xs[i] as number, path.ys[i] as number],
      [path.xs[j] as number, path.ys[j] as number],
      a,
      b,
    );
    if (x) return { i, u: x.u, side: x.side };
  }
  return null;
}

function extendGate(g: Gate, proj: Projection, margin: number): [Vec2, Vec2] {
  const a = proj.fwd(g.a);
  const b = proj.fwd(g.b);
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const ux = (b[0] - a[0]) / l;
  const uy = (b[1] - a[1]) / l;
  return [
    [a[0] - ux * margin, a[1] - uy * margin],
    [b[0] + ux * margin, b[1] + uy * margin],
  ];
}

/** Builds the closed path, re-indexed so that point 0 lies exactly on the start line. */
function trackPath(track: Track, proj: Projection, lapTimeMs: number): Path {
  const startM = extendGate(track.start, proj, 8);
  let pts: Vec2[];
  const outline = track.outline ?? [];
  if (outline.length >= 3) {
    const ctrl = outline.map((p) => proj.fwd(p));
    const f = ctrl[0] as Vec2;
    const l = ctrl[ctrl.length - 1] as Vec2;
    if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1) ctrl.pop();
    pts = resampleClosed(catmullRom(ctrl), PATH_STEP_M);
  } else {
    const per = Math.min(3000, Math.max(300, (20 * lapTimeMs) / 1000));
    pts = resampleClosed(
      catmullRom(ovalThrough(startM, track.direction === -1 ? -1 : 1, per)),
      PATH_STEP_M,
    );
  }
  let path = buildPath(pts);
  let x = firstCrossing(path, startM[0], startM[1]);
  if (x && track.direction !== 0 && x.side !== track.direction) {
    pts.reverse();
    path = buildPath(pts);
    x = firstCrossing(path, startM[0], startM[1]);
  }
  let i0 = 0;
  if (x) {
    const a = pts[x.i] as Vec2;
    const b = pts[(x.i + 1) % pts.length] as Vec2;
    const c: Vec2 = [a[0] + x.u * (b[0] - a[0]), a[1] + x.u * (b[1] - a[1])];
    pts.splice(x.i + 1, 0, c);
    i0 = x.i + 1;
    // drop near-duplicates around the inserted point
    const nb = pts[(i0 + 1) % pts.length] as Vec2;
    if (Math.hypot(nb[0] - c[0], nb[1] - c[1]) < 0.05) pts.splice((i0 + 1) % pts.length, 1);
    if (x.u < 0.05 / Math.max(1e-9, Math.hypot(b[0] - a[0], b[1] - a[1])) && i0 > 0) {
      pts.splice(i0 - 1, 1);
      i0 -= 1;
    }
  } else {
    // outline does not cross the start line: start at the point nearest to it
    let best = Infinity;
    pts.forEach((p, i) => {
      const d = Math.hypot(p[0], p[1]);
      if (d < best) {
        best = d;
        i0 = i;
      }
    });
  }
  const rotated = pts.slice(i0).concat(pts.slice(0, i0));
  return buildPath(rotated);
}

/** Arc length on `path` where it first crosses `gate`, or null. */
function arcOfGate(path: Path, gate: Gate, proj: Projection): number | null {
  const g = extendGate(gate, proj, 8);
  const x = firstCrossing(path, g[0], g[1]);
  return x ? (path.ss[x.i] as number) + x.u * (path.seg[x.i] as number) : null;
}

/**
 * Like `simulateSession`, plus the ground truth. `lapJitterMs` (default 0) varies each
 * lap time by up to ± that amount (seeded), mostly mid-lap so the speed at the start
 * line stays the same.
 */
export function simulateSessionDetailed(
  opts: SimulateOptions & { lapJitterMs?: number },
): SimulatedSession {
  const { track, laps, hz, lapTimeMs } = opts;
  if (!(hz > 0) || !(lapTimeMs > 0) || !(laps >= 0)) {
    throw new Error('simulateSession: hz, lapTimeMs must be > 0 and laps >= 0');
  }
  const noiseM = opts.noiseM ?? 0;
  const startT = opts.startT ?? 0;
  const rng = createRng(opts.seed ?? 1);
  const proj = makeProjection(midpoint(track.start));
  const path = trackPath(track, proj, lapTimeMs);
  const n = path.xs.length;
  const L = path.length;

  // speed profile scaled to the requested lap time
  const v0 = speedProfile(path);
  let T0 = 0;
  for (let i = 0; i < n; i++) {
    T0 += (2 * (path.seg[i] as number)) / ((v0[i] as number) + (v0[(i + 1) % n] as number));
  }
  const scale = T0 / (lapTimeMs / 1000);
  const v = v0.map((x) => x * scale);
  const w = path.ss.map((s) => Math.sin((Math.PI * s) / L) ** 2);
  let W = 0;
  for (let i = 0; i < n; i++) W += ((path.seg[i] as number) * (w[i] as number)) / (v[i] as number);
  const jitter = opts.lapJitterMs ?? 0;
  const eps: number[] = [];
  for (let k = 0; k < laps; k++) eps.push((jitter * (2 * rng() - 1)) / 1000 / W);

  // marks: start line (arc 0) then splits
  const marks: number[] = [0];
  for (const g of track.splits) {
    const s = arcOfGate(path, g, proj);
    marks.push(s ?? NaN);
  }

  // lead-in before the first crossing, lead-out after the last one
  const leadIn = Math.min(150, 0.25 * L);
  let i = n - 1;
  while (i > 0 && L - (path.ss[i] as number) < leadIn) i--;
  const leadOut = Math.min(60, 0.1 * L);

  const fixes: GpsFix[] = [];
  const crossings: number[] = [];
  const markTimes: number[][] = [];
  const dtFix = 1000 / hz;
  let j = 0;
  let segStart = startT; // time at the start of segment i, ms
  let passes = 0; // times point 0 has been reached
  let after = 0; // distance driven after the last crossing
  const speedAt = (idx: number, lap: number): number => {
    const e = lap >= 0 && lap < laps ? (eps[lap] as number) : 0;
    return (v[idx] as number) / (1 + e * (w[idx] as number));
  };
  for (;;) {
    if (i === 0) {
      crossings.push(segStart);
      passes++;
    }
    if (passes > laps && after >= leadOut) break;
    const lapNow = passes - 1; // lap in progress (−1 = lead-in, ≥ laps = lead-out)
    const inext = (i + 1) % n;
    const va = speedAt(i, lapNow);
    const vb = speedAt(inext, lapNow);
    const ds = path.seg[i] as number;
    const dur = (2 * ds) / (va + vb); // s
    const acc = (vb - va) / dur;
    const segEnd = segStart + dur * 1000;
    // record split marks inside this segment
    const s0 = path.ss[i] as number;
    for (let m = 1; m < marks.length; m++) {
      const sm = marks[m] as number;
      if (lapNow >= 0 && lapNow < laps && sm >= s0 && sm < s0 + ds) {
        const x = sm - s0;
        const tau = Math.abs(acc) < 1e-12 ? x / va : (-va + Math.sqrt(va * va + 2 * acc * x)) / acc;
        (markTimes[lapNow] ??= [])[m] = segStart + tau * 1000;
      }
    }
    // emit the fixes falling in this segment
    for (;;) {
      const tf = startT + Math.round(j * dtFix);
      if (tf >= segEnd) break;
      const tau = (tf - segStart) / 1000;
      const sAlong = Math.min(ds, va * tau + 0.5 * acc * tau * tau);
      const f = ds > 0 ? sAlong / ds : 0;
      let x = (path.xs[i] as number) + f * ((path.xs[inext] as number) - (path.xs[i] as number));
      let y = (path.ys[i] as number) + f * ((path.ys[inext] as number) - (path.ys[i] as number));
      let speed = va + acc * tau;
      let heading = path.hdg[i] as number;
      if (noiseM > 0) {
        x += gaussian(rng) * noiseM;
        y += gaussian(rng) * noiseM;
        speed = Math.max(0, speed + gaussian(rng) * 0.1 * noiseM);
        heading = normDeg(heading + gaussian(rng) * noiseM);
      }
      const ll = proj.inv(x, y);
      fixes.push({
        t: tf,
        lat: ll.lat,
        lon: ll.lon,
        speed,
        heading,
        hAcc: noiseM,
        sats: 14,
        fixType: 3,
        source: 'replay',
      });
      j++;
    }
    if (passes > laps) after += ds;
    segStart = segEnd;
    i = inext;
  }

  const lapTimesMs: number[] = [];
  const sectorTimesMs: number[][] = [];
  for (let k = 0; k < laps; k++) {
    const s = crossings[k] as number;
    const e = crossings[k + 1] as number;
    lapTimesMs.push(e - s);
    const bounds: number[] = [s];
    for (let m = 1; m < marks.length; m++) bounds.push(markTimes[k]?.[m] ?? NaN);
    bounds.push(e);
    const sect: number[] = [];
    for (let m = 0; m < marks.length; m++) {
      sect.push((bounds[m + 1] as number) - (bounds[m] as number));
    }
    sectorTimesMs.push(sect);
  }
  return { fixes, crossings, lapTimesMs, sectorTimesMs, lapLengthM: L };
}

/** Deterministic synthetic session (laps + lead-in/out) for tests and the in-app simulator. */
export function simulateSession(opts: SimulateOptions): GpsFix[] {
  return simulateSessionDetailed(opts).fixes;
}

/** Control points (metres, x east / y north) of the ~1 km demo circuit. */
const DEMO_CTRL: Vec2[] = [
  [-160, 0],
  [-80, 0],
  [0, 0],
  [80, 0],
  [150, 2],
  [200, 20],
  [218, 60],
  [200, 100],
  [155, 115],
  [100, 112],
  [50, 100],
  [10, 115],
  [-25, 145],
  [-70, 155],
  [-110, 135],
  [-115, 100],
  [-90, 75],
  [-110, 50],
  [-160, 45],
  [-205, 35],
  [-215, 12],
];

/**
 * Fictional ~1 km kart circuit (no real venue), start line on the main straight,
 * 3 sectors. Used by the fixtures and as the default circuit of the simulator mode.
 */
export function createDemoTrack(
  origin: LatLon = { lat: 46.2, lon: 2.2 },
  id = 'demo',
  now = 0,
): Track {
  const proj = makeProjection(origin);
  const path = buildPath(resampleClosed(catmullRom(DEMO_CTRL), PATH_STEP_M));
  const start = gateFromHeading(origin, 90, 15);
  const tmp: Track = {
    id,
    name: 'Demo',
    start,
    direction: 1,
    splits: [],
    outline: path.xs.map((x, k) => proj.inv(x, path.ys[k] as number)),
    source: 'builtin',
    createdAt: now,
    updatedAt: now,
  };
  const p = trackPath(tmp, proj, 45000);
  const splits: Gate[] = [];
  for (const frac of [1 / 3, 2 / 3]) {
    const s = frac * p.length;
    let k = 0;
    while (k < p.ss.length - 1 && (p.ss[k + 1] as number) <= s) k++;
    const f = (s - (p.ss[k] as number)) / (p.seg[k] as number);
    const kn = (k + 1) % p.xs.length;
    const c = proj.inv(
      (p.xs[k] as number) + f * ((p.xs[kn] as number) - (p.xs[k] as number)),
      (p.ys[k] as number) + f * ((p.ys[kn] as number) - (p.ys[k] as number)),
    );
    splits.push(gateFromHeading(c, p.hdg[k] as number, 15));
  }
  const outline: LatLon[] = [];
  for (let k = 0; k < p.xs.length; k += 5)
    outline.push(proj.inv(p.xs[k] as number, p.ys[k] as number));
  const round = (q: LatLon): LatLon => ({
    lat: Math.round(q.lat * 1e7) / 1e7,
    lon: Math.round(q.lon * 1e7) / 1e7,
  });
  return {
    ...tmp,
    name: 'Demo circuit',
    country: null,
    city: null,
    start: { a: round(start.a), b: round(start.b) },
    splits: splits.map((g) => ({ a: round(g.a), b: round(g.b) })),
    outline: outline.map(round),
    lengthM: Math.round(p.length),
  };
}
