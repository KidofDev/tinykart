import { createTimingEngine, type GpsFix, type TimingEvent } from '../src';
import { MAX_TRACE_POINTS } from '../src/engine';
import { demo, maxAbs, ovalTrack, runEngine, sim } from './helpers';

/** Max |measured − true| lap time over `seeds` sessions. */
function lapError(hz: number, noiseM: number, seeds: number[], laps = 6): number {
  const errs: number[] = [];
  for (const seed of seeds) {
    const r = sim({ hz, noiseM, seed, laps });
    const res = runEngine(demo, r.fixes);
    expect(res.laps).toHaveLength(laps);
    res.laps.forEach((l, k) => errs.push(l.timeMs - (r.lapTimesMs[k] as number)));
  }
  return maxAbs(errs);
}

describe('precision vs ground truth', () => {
  const seeds = [1, 18, 35, 52, 69];
  it('25 Hz without noise: < 1 ms', () => {
    expect(lapError(25, 0, [1])).toBeLessThan(1);
  });
  it('1 Hz without noise: < 1 ms', () => {
    expect(lapError(1, 0, [1])).toBeLessThan(1);
  });
  it('25 Hz with 0.7 m noise: < 50 ms', () => {
    expect(lapError(25, 0.7, seeds)).toBeLessThan(50);
  });
  it('1 Hz with 1.5 m noise: < 250 ms', () => {
    expect(lapError(1, 1.5, seeds)).toBeLessThan(250);
  });
  it('sector times without noise', () => {
    for (const hz of [25, 1]) {
      const r = sim({ hz, laps: 3 });
      const { laps } = runEngine(demo, r.fixes);
      laps.forEach((l, k) => {
        expect(l.valid).toBe(true);
        expect(l.sectorMs).toHaveLength(3);
        l.sectorMs.forEach((s, m) => {
          expect(Math.abs((s as number) - (r.sectorTimesMs[k]?.[m] as number))).toBeLessThan(1);
        });
        expect(Math.abs(l.distanceM - r.lapLengthM)).toBeLessThan(5);
      });
    }
  });
});

describe('laps, sectors and events', () => {
  it('emits start, sectors and laps in order with deltas', () => {
    const r = sim({ laps: 4, lapJitterMs: 1500, seed: 7 });
    const { engine, events, laps } = runEngine(demo, r.fixes);
    expect(events[0]?.type).toBe('start');
    expect(events.filter((e) => e.type === 'lap')).toHaveLength(4);
    expect(events.filter((e) => e.type === 'sector')).toHaveLength(12);
    const lapEvents = events.filter(
      (e): e is Extract<TimingEvent, { type: 'lap' }> => e.type === 'lap',
    );
    expect(lapEvents[0]?.deltaMs).toBeNull();
    expect(lapEvents[0]?.isBest).toBe(true);
    let best = Infinity;
    for (const e of lapEvents) {
      expect(e.isBest).toBe(e.lap.timeMs < best);
      if (best < Infinity) expect(e.deltaMs).toBeCloseTo(e.lap.timeMs - best, 6);
      best = Math.min(best, e.lap.timeMs);
    }
    const sectors = events.filter(
      (e): e is Extract<TimingEvent, { type: 'sector' }> => e.type === 'sector',
    );
    expect(sectors.slice(0, 3).map((s) => s.sectorIndex)).toEqual([0, 1, 2]);
    expect(sectors[0]?.deltaMs).toBeNull();
    expect(sectors[0]?.isBest).toBe(true);
    expect(sectors[3]?.deltaMs).not.toBeNull();
    const st = engine.getState();
    const bs = st.bestSectorsMs as number[];
    expect(bs).toHaveLength(3);
    expect(st.theoreticalBestMs).toBeCloseTo(bs[0]! + bs[1]! + bs[2]!, 6);
    expect(st.theoreticalBestMs!).toBeLessThanOrEqual(st.bestLap!.timeMs + 1e-6);
    expect(st.bestLap?.timeMs).toBe(Math.min(...laps.map((l) => l.timeMs)));
    expect(st.lastLap).toBe(laps[3]);
    expect(laps.map((l) => l.n)).toEqual([1, 2, 3, 4]);
    expect(laps[1]?.fixRange[0]).toBeLessThanOrEqual(laps[0]!.fixRange[1]);
    expect(laps[0]?.maxSpeed).toBeGreaterThan(laps[0]!.minSpeed);
  });

  it('missed split → null sector and invalid lap', () => {
    const far = { lat: demo.start.a.lat + 0.01, lon: demo.start.a.lon };
    const track = {
      ...demo,
      splits: [demo.splits[0]!, { a: far, b: { lat: far.lat + 0.0001, lon: far.lon } }],
    };
    const r = sim({ laps: 2 });
    const { laps, engine } = runEngine(track, r.fixes);
    expect(laps).toHaveLength(2);
    for (const l of laps) {
      expect(l.valid).toBe(false);
      expect(l.sectorMs[0]).not.toBeNull();
      expect(l.sectorMs[1]).toBeNull();
      expect(l.sectorMs[2]).toBeNull();
    }
    const st = engine.getState();
    expect(st.bestLap).toBeNull();
    expect(st.theoreticalBestMs).toBeNull();
  });

  it('track without splits: one sector = lap', () => {
    const t = ovalTrack();
    const r = sim({ track: t, laps: 2 });
    const { laps, engine, events } = runEngine(t, r.fixes);
    expect(laps).toHaveLength(2);
    expect(laps[0]?.sectorMs[0]).toBeCloseTo(laps[0]!.timeMs, 6);
    expect(events.some((e) => e.type === 'sector')).toBe(false);
    expect(engine.getState().theoreticalBestMs).toBeCloseTo(
      Math.min(...laps.map((l) => l.timeMs)),
      6,
    );
  });
});

describe('live state and predictive delta', () => {
  it('initial state', () => {
    const e = createTimingEngine();
    const s = e.getState();
    expect(s.running).toBe(false);
    expect(s.lapN).toBe(0);
    expect(s.deltaMs).toBeNull();
    expect(s.bestSectorsMs).toEqual([]);
    expect(s.theoreticalBestMs).toBeNull();
    expect(s.speed).toBeNull();
    expect(e.getDirection()).toBe(0);
  });

  it('delta ≈ 0 when driving exactly like the best lap, prediction = best', () => {
    const r = sim({ laps: 3, hz: 25 });
    const e = createTimingEngine();
    e.setTrack(demo);
    let maxD = 0;
    let checked = 0;
    for (const f of r.fixes) {
      e.push(f);
      const s = e.getState();
      if (s.running && s.lapN >= 2 && s.deltaMs != null) {
        maxD = Math.max(maxD, Math.abs(s.deltaMs));
        expect(s.predictedMs).toBeCloseTo(s.bestLap!.timeMs + s.deltaMs, 6);
        expect(s.deltaTrend).toBe(0);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
    expect(maxD).toBeLessThan(5);
  });

  it('delta grows with trend +1 on a slower lap, −1 on a faster one', () => {
    for (const [scale, sign] of [
      [1.05, 1],
      [0.95, -1],
    ] as const) {
      const base = sim({ laps: 1, hz: 25 });
      const other = sim({ laps: 1, hz: 25, lapTimeMs: 48000 * scale });
      const e = createTimingEngine();
      e.setTrack(demo);
      const firstLap = base.fixes.filter((f) => f.t < (base.crossings[1] as number) + 200);
      for (const f of firstLap) e.push(f);
      expect(e.getLaps()).toHaveLength(1);
      // second lap: time-shift the other session so it starts at the same crossing
      const off = (base.crossings[1] as number) - (other.crossings[0] as number);
      const lastT = firstLap[firstLap.length - 1]!.t;
      const trends: number[] = [];
      let lastDelta = 0;
      for (const f of other.fixes) {
        const t = f.t + off;
        if (t <= lastT) continue;
        e.push({ ...f, t });
        const s = e.getState();
        if (s.running && s.lapN === 2 && s.lapElapsedMs > 5000 && s.deltaMs != null) {
          trends.push(s.deltaTrend);
          lastDelta = s.deltaMs;
        }
        if (s.lapN === 2 && s.lapElapsedMs > 40000) break;
      }
      expect(Math.sign(lastDelta)).toBe(sign);
      expect(Math.abs(lastDelta)).toBeGreaterThan(1000);
      const share = trends.filter((x) => x === sign).length / trends.length;
      expect(share).toBeGreaterThan(0.8);
    }
  });

  it('speed derived from fixes when missing', () => {
    const r = sim({ laps: 1 });
    const fixes = r.fixes.map((f) => ({ ...f, speed: null, heading: null }));
    const { engine, laps } = runEngine(demo, fixes);
    expect(laps).toHaveLength(1);
    expect(Math.abs(laps[0]!.timeMs - r.lapTimesMs[0]!)).toBeLessThan(5);
    expect(engine.getState().speed as number).toBeGreaterThan(3);
    expect(laps[0]!.maxSpeed).toBeGreaterThan(laps[0]!.minSpeed);
  });
});

describe('robustness', () => {
  it('ignores inaccurate, duplicate, non-increasing, invalid and no-fix samples', () => {
    const r = sim({ laps: 2 });
    const noisy: GpsFix[] = [];
    r.fixes.forEach((f, i) => {
      noisy.push(f);
      if (i % 50 === 0) noisy.push({ ...f });
      if (i % 77 === 0) noisy.push({ ...f, t: f.t - 10 });
      if (i % 91 === 0) noisy.push({ ...f, t: f.t + 1, lat: f.lat + 0.01, hAcc: 40 });
      if (i % 93 === 0) noisy.push({ ...f, t: f.t + 2, lat: NaN });
      if (i % 97 === 0) noisy.push({ ...f, t: f.t + 3, lat: 95 });
      if (i % 99 === 0) noisy.push({ ...f, t: f.t + 4, fixType: 0, lat: f.lat + 0.01 });
    });
    const ref = runEngine(demo, r.fixes);
    const res = runEngine(demo, noisy);
    expect(res.laps.map((l) => l.timeMs)).toEqual(ref.laps.map((l) => l.timeMs));
    expect(res.engine.getFixes().length).toBe(r.fixes.length);
  });

  it('rejects isolated position jumps, re-anchors on persistent ones', () => {
    const r = sim({ laps: 2 });
    const jumpy = r.fixes.map((f, i) =>
      i % 200 === 100 ? { ...f, lat: f.lat + 0.002, hAcc: 1 } : f,
    );
    const ref = runEngine(demo, r.fixes).laps.map((l) => l.timeMs);
    const got = runEngine(demo, jumpy).laps.map((l) => l.timeMs);
    expect(got).toHaveLength(ref.length);
    got.forEach((t, k) => expect(Math.abs(t - ref[k]!)).toBeLessThan(1));
    // a permanent offset is accepted after a few fixes
    const e = createTimingEngine();
    e.setTrack(demo);
    r.fixes.slice(0, 10).forEach((f) => e.push(f));
    r.fixes.slice(10, 20).forEach((f) => e.push({ ...f, lat: f.lat + 0.01 }));
    expect(e.getFixes().length).toBeGreaterThan(10);
  });

  it('GPS gap > 2 s invalidates the lap but keeps timing', () => {
    const r = sim({ laps: 3 });
    const c = r.crossings;
    const mid = ((c[1] as number) + (c[2] as number)) / 2;
    const gapped = r.fixes.filter((f) => f.t < mid || f.t > mid + 3000);
    const { laps } = runEngine(demo, gapped);
    expect(laps).toHaveLength(3);
    expect(laps.map((l) => l.valid)).toEqual([true, false, true]);
    expect(Math.abs(laps[1]!.timeMs - r.lapTimesMs[1]!)).toBeLessThan(1);
  });

  it('gap across the start line still produces an invalid lap', () => {
    const r = sim({ laps: 3 });
    const c1 = r.crossings[1] as number;
    const gapped = r.fixes.filter((f) => f.t < c1 - 1500 || f.t > c1 + 1500);
    const { laps } = runEngine(demo, gapped);
    expect(laps).toHaveLength(3);
    expect(laps[1]!.valid).toBe(false);
  });

  it('hysteresis: jitter on the line gives a single crossing', () => {
    const t = ovalTrack();
    const r = sim({ track: t, laps: 2 });
    const c0 = r.crossings[0] as number;
    const wobble: GpsFix[] = [];
    for (const f of r.fixes) {
      wobble.push(f);
      if (Math.abs(f.t - c0) < 200) {
        const back = r.fixes.find((g) => g.t >= f.t - 160)!;
        wobble.push({ ...back, t: f.t + 10, hAcc: null });
        wobble.push({ ...f, t: f.t + 20, hAcc: null });
      }
    }
    const { events, laps } = runEngine(t, wobble);
    expect(events.filter((e) => e.type === 'start')).toHaveLength(1);
    expect(laps).toHaveLength(2);
  });

  it('laps shorter than minLapMs are ignored', () => {
    const t = ovalTrack();
    const r = sim({ track: t, laps: 3, lapTimeMs: 12000 });
    const { laps, events } = runEngine(t, r.fixes);
    expect(events.filter((e) => e.type === 'start')).toHaveLength(1);
    expect(laps.length).toBeLessThan(3);
    for (const l of laps) expect(l.timeMs).toBeGreaterThanOrEqual(15000);
    expect(runEngine(t, r.fixes, { minLapMs: 5000 }).laps).toHaveLength(3);
  });

  it('wrong direction is ignored; direction 0 is learnt', () => {
    const r = sim({ track: ovalTrack(1), laps: 2 });
    expect(runEngine(ovalTrack(-1), r.fixes).laps).toHaveLength(0);
    const learnt = runEngine(ovalTrack(0), r.fixes);
    expect(learnt.laps).toHaveLength(2);
    expect(learnt.engine.getDirection()).toBe(1);
    const rev = sim({ track: ovalTrack(-1), laps: 2 });
    const l2 = runEngine(ovalTrack(0), rev.fixes);
    expect(l2.engine.getDirection()).toBe(-1);
    expect(l2.laps).toHaveLength(2);
  });

  it('works without a track (no events) and with gateMarginM option', () => {
    const r = sim({ laps: 1 });
    expect(runEngine(null, r.fixes).events).toHaveLength(0);
    expect(runEngine(demo, r.fixes, { gateMarginM: 0 }).laps).toHaveLength(1);
  });
});

describe('track changes and reset', () => {
  it('setTrack mid-session keeps fixes; same id keeps laps, new id clears', () => {
    const t = ovalTrack(0, 'a');
    const r = sim({ track: ovalTrack(1, 'a'), laps: 3 });
    const e = createTimingEngine();
    e.setTrack(t);
    const half = Math.floor(r.fixes.length / 2);
    r.fixes.slice(0, half).forEach((f) => e.push(f));
    const before = e.getLaps().length;
    expect(before).toBeGreaterThan(0);
    e.setTrack(t);
    expect(e.getLaps()).toHaveLength(before);
    expect(e.getDirection()).toBe(1);
    expect(e.getState().running).toBe(false);
    e.setTrack(ovalTrack(0, 'b'));
    expect(e.getLaps()).toHaveLength(0);
    expect(e.getDirection()).toBe(0);
    r.fixes.slice(half).forEach((f) => e.push(f));
    expect(e.getFixes()).toHaveLength(r.fixes.length);
    expect(e.getLaps().length).toBeGreaterThan(0);
    e.reset();
    expect(e.getFixes()).toHaveLength(0);
    expect(e.getLaps()).toHaveLength(0);
    expect(e.getState().bestLap).toBeNull();
  });

  it('setTrack before any fix, then fixes', () => {
    const e = createTimingEngine();
    e.setTrack(demo);
    e.setTrack(demo);
    const r = sim({ laps: 1 });
    r.fixes.forEach((f) => e.push(f));
    expect(e.getLaps()).toHaveLength(1);
  });
});

describe('performance and memory', () => {
  it('30 min at 25 Hz (45 000 fixes) in < 1 s with bounded reference trace', () => {
    const r = sim({ laps: 39, hz: 25, lapTimeMs: 47000, lapJitterMs: 800, seed: 3 });
    const fixes = r.fixes.slice(0, 45000);
    expect(fixes.length).toBe(45000);
    const e = createTimingEngine();
    e.setTrack(demo);
    let maxRef = 0;
    let maxTrend = 0;
    const t0 = performance.now();
    for (const f of fixes) e.push(f);
    const ms = performance.now() - t0;
    // second pass to sample the internal structures (not timed)
    const e2 = createTimingEngine();
    e2.setTrack(demo);
    for (const f of fixes) {
      e2.push(f);
      const s = e2.debugStats();
      maxRef = Math.max(maxRef, s.refPoints);
      maxTrend = Math.max(maxTrend, s.trendPoints);
    }
    expect(ms).toBeLessThan(1000);
    expect(e.getLaps().length).toBeGreaterThanOrEqual(35);
    // at most one reference point per 0.5 m of one lap
    expect(maxRef).toBeLessThan(r.lapLengthM / 0.5 + 10);
    expect(maxRef).toBeLessThanOrEqual(MAX_TRACE_POINTS);
    expect(maxTrend).toBeLessThan(40);
  });
});
