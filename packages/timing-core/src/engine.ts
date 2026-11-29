/**
 * Stateful lap timing engine (pure TS, no I/O). See README.md for the algorithms.
 *
 * Pipeline per fix: validation → outlier gate → velocity-aided Kalman smoothing of the
 * position → gate crossings (start + splits) on the smoothed segment, refined with a
 * cubic Hermite curve built from the Doppler velocities → distance / trace / delta.
 */
import { bestSectors } from './analysis';
import {
  angleDiffDeg,
  D2R,
  hermiteCrossing,
  interp,
  makeProjection,
  midpoint,
  segmentIntersection,
  velocityOf,
  type Projection,
  type Vec2,
} from './geometry';
import type {
  Gate,
  GpsFix,
  Lap,
  LiveState,
  TimingEngine,
  TimingEngineOptions,
  TimingEvent,
  Track,
} from './types';

/** A gap longer than this between two accepted fixes invalidates the lap. */
export const MAX_GAP_MS = 2000;
/** Faster than this between two fixes (beyond the accuracy budget) is a position jump. */
const MAX_PLAUSIBLE_SPEED = 90;
/** After this many consecutive rejected jumps the engine re-anchors on the new position. */
const MAX_REJECT_RUN = 3;
/** Bound of the per-lap trace (≈ 10 km at 0.5 m spacing) — keeps memory bounded. */
export const MAX_TRACE_POINTS = 20000;
const TRACE_MIN_STEP_M = 0.5;
const TREND_WINDOW_MS = 1100;
/** |d(delta)/dt| below this (ms per ms) is reported as stable. */
const TREND_THRESHOLD = 0.02;
const OFF_TRACK_M = 25;

interface GateM {
  a: Vec2;
  b: Vec2;
}

interface Node {
  t: number;
  /** smoothed projected position */
  p: Vec2;
  vel: Vec2 | null;
  heading: number | null;
  /** measured (Doppler) speed */
  speedMeas: number | null;
  hAcc: number | null;
}

/** Growable trace of the lap in progress: projected position, distance, elapsed time. */
class Trace {
  xs: number[] = [];
  ys: number[] = [];
  ds: number[] = [];
  ts: number[] = [];
  get length(): number {
    return this.ds.length;
  }
  push(x: number, y: number, d: number, t: number): void {
    if (this.ds.length >= MAX_TRACE_POINTS) return;
    this.xs.push(x);
    this.ys.push(y);
    this.ds.push(d);
    this.ts.push(t);
  }
  lastD(): number {
    return this.ds.length ? (this.ds[this.ds.length - 1] as number) : -Infinity;
  }
}

/** Extra introspection used by tests (not part of the contract). */
export interface TimingEngineDebug {
  debugStats(): { refPoints: number; tracePoints: number; trendPoints: number; fixes: number };
}

export function createTimingEngine(opts?: TimingEngineOptions): TimingEngine & TimingEngineDebug {
  const minLapMs = opts?.minLapMs ?? 15000;
  const maxHAccM = opts?.maxHAccM ?? 25;

  // --- track
  let track: Track | null = null;
  let proj: Projection | null = null;
  let startGate: GateM | null = null;
  let splitGates: GateM[] = [];
  let direction: -1 | 0 | 1 = 0;

  // --- session
  let fixes: GpsFix[] = [];
  let laps: Lap[] = [];
  let bestLap: Lap | null = null;
  let lastLap: Lap | null = null;
  let bestSect: (number | null)[] = [];
  let ref: Trace | null = null;
  let prev: Node | null = null;
  let kalmanP = 0;
  let rejectRun = 0;
  let lastT: number | null = null;
  let lastSpeed: number | null = null;
  let lastCrossT: number | null = null;

  // --- lap in progress
  let running = false;
  let lapN = 0;
  let lapStartT = 0;
  let lapStartIdx = 0;
  let dist = 0;
  let splitT: (number | null)[] = [];
  let nextSplit = 0;
  let lapGap = false;
  let maxSpd = -Infinity;
  let minSpd = Infinity;
  let trace = new Trace();
  let cursor = 0;
  let deltaMs: number | null = null;
  let trendT: number[] = [];
  let trendD: number[] = [];

  function gateToM(g: Gate, p: Projection): GateM {
    const a = p.fwd(g.a);
    const b = p.fwd(g.b);
    let ex = b[0] - a[0];
    let ey = b[1] - a[1];
    const len = Math.hypot(ex, ey) || 1;
    ex /= len;
    ey /= len;
    // hand-placed (short) gates get a margin, heading gates (30 m) are used as is
    const m = opts?.gateMarginM ?? (len < 25 ? 8 : 0);
    return { a: [a[0] - ex * m, a[1] - ey * m], b: [b[0] + ex * m, b[1] + ey * m] };
  }

  function nodeOf(fix: GpsFix, p: Vec2): Node {
    return {
      t: fix.t,
      p,
      vel: velocityOf(fix.speed, fix.heading),
      heading: fix.heading,
      speedMeas: fix.speed != null && Number.isFinite(fix.speed) ? fix.speed : null,
      hAcc: fix.hAcc,
    };
  }

  function resetLap(): void {
    running = false;
    lapStartT = 0;
    lapStartIdx = 0;
    dist = 0;
    splitT = splitGates.map(() => null);
    nextSplit = 0;
    lapGap = false;
    maxSpd = -Infinity;
    minSpd = Infinity;
    trace = new Trace();
    cursor = 0;
    deltaMs = null;
    trendT = [];
    trendD = [];
  }

  function resetSession(): void {
    fixes = [];
    laps = [];
    bestLap = null;
    lastLap = null;
    bestSect = [];
    ref = null;
    prev = null;
    kalmanP = 0;
    rejectRun = 0;
    lastT = null;
    lastSpeed = null;
    lastCrossT = null;
    lapN = 0;
    resetLap();
  }

  function setTrack(t: Track): void {
    const sameTrack = track != null && track.id === t.id;
    const learnt = direction;
    track = t;
    proj = makeProjection(midpoint(t.start));
    startGate = gateToM(t.start, proj);
    splitGates = t.splits.map((g) => gateToM(g, proj as Projection));
    direction = t.direction !== 0 ? t.direction : sameTrack ? learnt : 0;
    if (!sameTrack) {
      laps = [];
      bestLap = null;
      lastLap = null;
      bestSect = [];
      ref = null;
      lapN = 0;
    }
    lastCrossT = null;
    resetLap();
    // re-project the last fix so the next segment can be tested immediately
    const last = fixes[fixes.length - 1];
    if (last) {
      prev = nodeOf(last, proj.fwd(last));
      kalmanP = last.hAcc != null ? last.hAcc * last.hAcc : 0;
    } else {
      prev = null;
    }
  }

  function computeDelta(p: Vec2, elapsed: number, speed: number, dt: number): number | null {
    if (!ref || ref.length < 2) return null;
    const n = ref.length;
    const dLimit = (ref.ds[cursor] as number) + Math.max(10, 2 * speed * dt + 5);
    let bestI = -1;
    let bestF = 0;
    let bestD2 = Infinity;
    for (let i = Math.max(0, cursor - 2); i < n - 1; i++) {
      if ((ref.ds[i] as number) > dLimit) break;
      const x0 = ref.xs[i] as number;
      const y0 = ref.ys[i] as number;
      const sx = (ref.xs[i + 1] as number) - x0;
      const sy = (ref.ys[i + 1] as number) - y0;
      const l2 = sx * sx + sy * sy;
      let f = l2 > 0 ? ((p[0] - x0) * sx + (p[1] - y0) * sy) / l2 : 0;
      f = f < 0 ? 0 : f > 1 ? 1 : f;
      const qx = x0 + f * sx - p[0];
      const qy = y0 + f * sy - p[1];
      const d2 = qx * qx + qy * qy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestI = i;
        bestF = f;
      }
    }
    let tRef: number;
    if (bestI >= 0 && bestD2 <= OFF_TRACK_M * OFF_TRACK_M) {
      cursor = bestI;
      const t0 = ref.ts[bestI] as number;
      tRef = t0 + bestF * ((ref.ts[bestI + 1] as number) - t0);
    } else {
      // off the reference line (pit lane, big detour): fall back to equal distance
      tRef = interp(ref.ds, ref.ts, dist);
    }
    return elapsed - tRef;
  }

  function trend(): -1 | 0 | 1 {
    const n = trendT.length;
    if (n < 2) return 0;
    const t0 = trendT[0] as number;
    if ((trendT[n - 1] as number) - t0 < 300) return 0;
    let st = 0;
    let sd = 0;
    for (let i = 0; i < n; i++) {
      st += (trendT[i] as number) - t0;
      sd += trendD[i] as number;
    }
    const mt = st / n;
    const md = sd / n;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
      const x = (trendT[i] as number) - t0 - mt;
      num += x * ((trendD[i] as number) - md);
      den += x * x;
    }
    const slope = num / den;
    return slope > TREND_THRESHOLD ? 1 : slope < -TREND_THRESHOLD ? -1 : 0;
  }

  function finishLap(endT: number, endIdx: number, events: TimingEvent[], endP: Vec2): void {
    const nSect = splitGates.length + 1;
    const bounds: (number | null)[] = [lapStartT, ...splitT, endT];
    const sectorMs: (number | null)[] = [];
    for (let k = 0; k < nSect; k++) {
      const s = bounds[k] ?? null;
      const e = bounds[k + 1] ?? null;
      sectorMs.push(s != null && e != null ? e - s : null);
    }
    const last = sectorMs[nSect - 1] ?? null;
    if (nSect > 1 && last != null) events.push(sectorEvent(endT, nSect - 1, last));
    const timeMs = endT - lapStartT;
    const valid = !lapGap && sectorMs.every((s) => s != null);
    const lap: Lap = {
      n: lapN,
      startT: lapStartT,
      endT,
      timeMs,
      distanceM: dist,
      sectorMs,
      maxSpeed: Number.isFinite(maxSpd) ? maxSpd : 0,
      minSpeed: Number.isFinite(minSpd) ? minSpd : 0,
      valid,
      fixRange: [lapStartIdx, endIdx],
    };
    const isBest = valid && (bestLap == null || timeMs < bestLap.timeMs);
    const delta = bestLap ? timeMs - bestLap.timeMs : null;
    laps.push(lap);
    lastLap = lap;
    if (isBest) {
      bestLap = lap;
      trace.push(endP[0], endP[1], dist, timeMs);
      ref = trace;
    }
    if (valid) bestSect = bestSectors(laps);
    events.push({ type: 'lap', t: endT, lap, isBest, deltaMs: delta });
  }

  function sectorEvent(t: number, sectorIndex: number, ms: number): TimingEvent {
    const best = bestSect[sectorIndex] ?? null;
    return {
      type: 'sector',
      t,
      lapN,
      sectorIndex,
      sectorMs: ms,
      deltaMs: best == null ? null : ms - best,
      isBest: best == null || ms < best,
    };
  }

  function startLap(t: number, startIdx: number, gap: boolean, p: Vec2): void {
    resetLap();
    running = true;
    lapN += 1;
    lapStartT = t;
    lapStartIdx = startIdx;
    lapGap = gap;
    trace.push(p[0], p[1], 0, 0);
  }

  function push(fix: GpsFix): TimingEvent[] {
    const events: TimingEvent[] = [];
    if (!Number.isFinite(fix.t) || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lon)) {
      return events;
    }
    if (Math.abs(fix.lat) > 90 || Math.abs(fix.lon) > 180) return events;
    if (lastT != null && fix.t <= lastT) return events;
    if (fix.hAcc != null && fix.hAcc > maxHAccM) return events;
    if (fix.fixType != null && (fix.fixType === 0 || fix.fixType === 5)) return events;

    if (!proj) proj = makeProjection(fix);
    const z = proj.fwd(fix);
    const dtMs = prev ? fix.t - prev.t : 0;
    const dt = dtMs / 1000;
    const gap = prev != null && dtMs > MAX_GAP_MS;

    // position jump (multipath, cold start…) → drop, unless it persists
    if (prev && !gap) {
      const jump = Math.hypot(z[0] - prev.p[0], z[1] - prev.p[1]);
      const limit = MAX_PLAUSIBLE_SPEED * dt + 3 * ((prev.hAcc ?? 5) + (fix.hAcc ?? 5)) + 5;
      if (jump > limit && rejectRun < MAX_REJECT_RUN) {
        rejectRun++;
        return events;
      }
    }
    rejectRun = 0;

    // velocity-aided Kalman smoothing (per axis, shared variance)
    const node = nodeOf(fix, z);
    const r = fix.hAcc != null && fix.hAcc > 0 ? fix.hAcc * fix.hAcc : 0;
    if (prev && !gap && node.vel && prev.vel && r > 0) {
      const vx = (prev.vel[0] + node.vel[0]) / 2;
      const vy = (prev.vel[1] + node.vel[1]) / 2;
      const pred: Vec2 = [prev.p[0] + vx * dt, prev.p[1] + vy * dt];
      const step = Math.hypot(vx, vy) * dt;
      const turn = Math.abs(angleDiffDeg(prev.heading as number, fix.heading as number)) * D2R;
      const q = (0.25 * dt) ** 2 + (0.02 * step) ** 2 + (0.1 * step * turn) ** 2;
      const pp = kalmanP + q;
      const ix = z[0] - pred[0];
      const iy = z[1] - pred[1];
      if (Math.hypot(ix, iy) > 4 * Math.sqrt(pp + r) + 1) {
        kalmanP = r; // model break: restart on the measurement
      } else {
        const k = pp / (pp + r);
        node.p = [pred[0] + k * ix, pred[1] + k * iy];
        kalmanP = (1 - k) * pp;
      }
    } else {
      kalmanP = r;
    }

    const speed =
      node.speedMeas ??
      (prev && dt > 0 ? Math.hypot(z[0] - prev.p[0], z[1] - prev.p[1]) / dt : null);
    const idx = fixes.length;
    fixes.push(fix);
    lastT = fix.t;
    lastSpeed = speed;

    if (prev && startGate) {
      if (gap && running) lapGap = true;
      const segLen =
        node.speedMeas != null && prev.speedMeas != null
          ? ((node.speedMeas + prev.speedMeas) / 2) * dt
          : Math.hypot(node.p[0] - prev.p[0], node.p[1] - prev.p[1]);
      const cands: { u: number; gate: GateM; split: number; side: -1 | 1 }[] = [];
      const xs = segmentIntersection(prev.p, node.p, startGate.a, startGate.b);
      if (xs && xs.u > 0) cands.push({ u: xs.u, gate: startGate, split: -1, side: xs.side });
      if (running) {
        for (let j = nextSplit; j < splitGates.length; j++) {
          const g = splitGates[j] as GateM;
          const x = segmentIntersection(prev.p, node.p, g.a, g.b);
          if (x && x.u > 0) cands.push({ u: x.u, gate: g, split: j, side: x.side });
        }
      }
      if (cands.length > 1) cands.sort((a, b) => a.u - b.u);
      let used = 0;
      for (const c of cands) {
        const tau = hermiteCrossing(
          prev.p,
          node.p,
          prev.vel,
          node.vel,
          dt,
          c.gate.a,
          c.gate.b,
          c.u,
        );
        const tc = prev.t + tau * dtMs;
        if (c.split < 0) {
          if (direction === 0) direction = c.side;
          if (c.side !== direction) continue; // wrong way
          if (lastCrossT != null && tc - lastCrossT < minLapMs) continue; // GPS noise / too short
          if (tau > used) {
            dist += segLen * (tau - used);
            used = tau;
          }
          const cp = hermitePoint(prev, node, dt, tau);
          if (running) finishLap(tc, idx, events, cp);
          else events.push({ type: 'start', t: tc });
          startLap(tc, idx - 1, gap, cp);
          lastCrossT = tc;
        } else {
          if (!running || c.split < nextSplit || tc <= lapStartT) continue;
          if (tau > used) {
            dist += segLen * (tau - used);
            used = tau;
          }
          splitT[c.split] = tc;
          nextSplit = c.split + 1;
          const s = c.split === 0 ? lapStartT : (splitT[c.split - 1] ?? null);
          if (s != null) events.push(sectorEvent(tc, c.split, tc - s));
        }
      }
      dist += segLen * (1 - used);
    }

    if (running) {
      if (speed != null) {
        if (speed > maxSpd) maxSpd = speed;
        if (speed < minSpd) minSpd = speed;
      }
      if (dist - trace.lastD() >= TRACE_MIN_STEP_M) {
        trace.push(node.p[0], node.p[1], dist, fix.t - lapStartT);
      }
      const elapsed = fix.t - lapStartT;
      deltaMs = computeDelta(node.p, elapsed, speed ?? 0, dt);
      if (deltaMs != null) {
        trendT.push(fix.t);
        trendD.push(deltaMs);
        while (trendT.length && (trendT[0] as number) < fix.t - TREND_WINDOW_MS) {
          trendT.shift();
          trendD.shift();
        }
      }
    }
    prev = node;
    return events;
  }

  function hermitePoint(a: Node, b: Node, dt: number, s: number): Vec2 {
    if (!a.vel || !b.vel) {
      return [a.p[0] + s * (b.p[0] - a.p[0]), a.p[1] + s * (b.p[1] - a.p[1])];
    }
    const s2 = s * s;
    const s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1;
    const h10 = s3 - 2 * s2 + s;
    const h01 = -2 * s3 + 3 * s2;
    const h11 = s3 - s2;
    return [
      h00 * a.p[0] + h10 * a.vel[0] * dt + h01 * b.p[0] + h11 * b.vel[0] * dt,
      h00 * a.p[1] + h10 * a.vel[1] * dt + h01 * b.p[1] + h11 * b.vel[1] * dt,
    ];
  }

  function getState(): LiveState {
    const nSect = track ? track.splits.length + 1 : 0;
    const bs: (number | null)[] = [];
    for (let k = 0; k < nSect; k++) bs.push(bestSect[k] ?? null);
    const theo =
      nSect > 0 && bs.every((s) => s != null)
        ? bs.reduce<number>((a, s) => a + (s as number), 0)
        : null;
    return {
      running,
      lapN: running ? lapN : 0,
      lapElapsedMs: running && lastT != null ? lastT - lapStartT : 0,
      lapDistanceM: running ? dist : 0,
      currentSector: running ? nextSplit : 0,
      deltaMs: running ? deltaMs : null,
      deltaTrend: running ? trend() : 0,
      predictedMs: running && deltaMs != null && bestLap ? bestLap.timeMs + deltaMs : null,
      lastLap,
      bestLap,
      bestSectorsMs: bs,
      theoreticalBestMs: theo,
      speed: lastSpeed,
    };
  }

  return {
    setTrack,
    reset: resetSession,
    push,
    getState,
    getLaps: () => laps.slice(),
    getFixes: () => fixes,
    getDirection: () => direction,
    debugStats: () => ({
      refPoints: ref ? ref.length : 0,
      tracePoints: trace.length,
      trendPoints: trendT.length,
      fixes: fixes.length,
    }),
  };
}
