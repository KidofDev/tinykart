import { createTimingEngine, makeProjection, type GpsFix, type Lap, type LiveState } from '../src';
import { buildReferenceTrace } from '../src/engine';
import { demo, ovalTrack, runEngine, sim } from './helpers';

/** Records a session and returns its fixes and laps (the reference source). */
function record(opts: Parameters<typeof sim>[0]): { fixes: readonly GpsFix[]; laps: Lap[] } {
  const r = sim(opts);
  const { engine, laps } = runEngine(demo, r.fixes);
  return { fixes: engine.getFixes(), laps };
}

/** Feeds fixes and collects the state after each one. */
function drive(
  e: ReturnType<typeof createTimingEngine>,
  fixes: readonly GpsFix[],
  each?: (s: LiveState, f: GpsFix) => void,
): LiveState[] {
  const out: LiveState[] = [];
  for (const f of fixes) {
    e.push(f);
    const s = e.getState();
    out.push(s);
    each?.(s, f);
  }
  return out;
}

const inLap = (states: LiveState[], n: number) =>
  states.filter((s) => s.running && s.lapN === n && s.lapElapsedMs > 500);

describe('external reference lap (live delta vs personal record)', () => {
  it('delta ≈ 0 when replaying exactly the reference lap, on a shifted clock', () => {
    const src = record({ laps: 2, hz: 25 });
    const refLap = src.laps[0]!;
    const e = createTimingEngine();
    e.setTrack(demo);
    e.setReferenceLap({ fixes: src.fixes, lap: refLap });
    const shift = 987_654_321;
    const states = drive(
      e,
      src.fixes.map((f) => ({ ...f, t: f.t + shift })),
    );
    const lap1 = inLap(states, 1);
    expect(lap1.length).toBeGreaterThan(1000);
    let maxD = 0;
    for (const s of lap1) {
      expect(s.deltaReference).toBe('reference');
      expect(s.deltaMs).not.toBeNull();
      expect(s.predictedMs).toBeCloseTo(refLap.timeMs + (s.deltaMs as number), 6);
      maxD = Math.max(maxD, Math.abs(s.deltaMs as number));
    }
    expect(maxD).toBeLessThan(10);
  });

  it('reference from another session with another clock and GPS noise', () => {
    const src = record({ laps: 1, hz: 25, startT: 1_700_000_000_000, noiseM: 0.5, seed: 7 });
    const live = sim({ laps: 1, hz: 25, noiseM: 0.5, seed: 11 });
    const e = createTimingEngine();
    e.setTrack(demo);
    e.setReferenceLap({ fixes: src.fixes, lap: src.laps[0]! });
    const lap1 = inLap(drive(e, live.fixes), 1);
    expect(lap1.length).toBeGreaterThan(1000);
    const ds = lap1.map((s) => s.deltaMs as number);
    expect(lap1.every((s) => s.deltaReference === 'reference')).toBe(true);
    expect(Math.max(...ds.map(Math.abs))).toBeLessThan(50);
  });

  it('best-of-both: switches to the session best once it is faster', () => {
    const slow = record({ laps: 1, hz: 25, lapTimeMs: 50000 });
    const live = sim({ laps: 3, hz: 25, lapTimeMs: 48000 });
    const e = createTimingEngine();
    e.setTrack(demo);
    e.setReferenceLap({ fixes: slow.fixes, lap: slow.laps[0]! });
    const states = drive(e, live.fixes);
    const lap1 = inLap(states, 1);
    expect(lap1.every((s) => s.deltaReference === 'reference')).toBe(true);
    // 2 s faster than the reference by the end of the lap
    expect(lap1[lap1.length - 1]!.deltaMs as number).toBeLessThan(-1500);
    const lap2 = inLap(states, 2);
    expect(lap2.length).toBeGreaterThan(1000);
    for (const s of lap2) {
      expect(s.deltaReference).toBe('session');
      expect(Math.abs(s.deltaMs as number)).toBeLessThan(5);
      expect(s.predictedMs).toBeCloseTo(s.bestLap!.timeMs + (s.deltaMs as number), 6);
    }
  });

  it('best-of-both keeps a faster reference; "reference" mode keeps a slower one', () => {
    const fast = record({ laps: 1, hz: 25, lapTimeMs: 46000 });
    const slow = record({ laps: 1, hz: 25, lapTimeMs: 50000 });
    const live = sim({ laps: 2, hz: 25, lapTimeMs: 48000 });
    for (const [src, mode] of [
      [fast, undefined],
      [slow, 'reference'],
    ] as const) {
      const e = createTimingEngine();
      e.setTrack(demo);
      e.setReferenceLap({ fixes: src.fixes, lap: src.laps[0]! }, mode);
      const lap2 = inLap(drive(e, live.fixes), 2);
      expect(lap2.length).toBeGreaterThan(1000);
      expect(lap2.every((s) => s.deltaReference === 'reference')).toBe(true);
      const end = lap2[lap2.length - 1]!.deltaMs as number;
      expect(Math.sign(end)).toBe(src === fast ? 1 : -1);
    }
  });

  it('null disables the reference; "session-best" ignores it', () => {
    const src = record({ laps: 1, hz: 25 });
    const live = sim({ laps: 2, hz: 25 });
    for (const variant of ['null', 'session-best'] as const) {
      const e = createTimingEngine();
      e.setTrack(demo);
      e.setReferenceLap({ fixes: src.fixes, lap: src.laps[0]! });
      if (variant === 'null') e.setReferenceLap(null);
      else e.setReferenceLap({ fixes: src.fixes, lap: src.laps[0]! }, 'session-best');
      const states = drive(e, live.fixes);
      for (const s of inLap(states, 1)) {
        expect(s.deltaMs).toBeNull();
        expect(s.deltaReference).toBeNull();
        expect(s.predictedMs).toBeNull();
      }
      expect(inLap(states, 2).every((s) => s.deltaReference === 'session')).toBe(true);
    }
    expect(createTimingEngine().getState().deltaReference).toBeNull();
  });

  it('set mid-lap: the search starts where the kart is', () => {
    const src = record({ laps: 1, hz: 25 });
    const live = sim({ laps: 1, hz: 25 });
    const e = createTimingEngine();
    e.setTrack(demo);
    const ds: number[] = [];
    let set = false;
    drive(e, live.fixes, (s) => {
      if (s.running && s.lapElapsedMs > 20000 && !set) {
        e.setReferenceLap({ fixes: src.fixes, lap: src.laps[0]! });
        set = true;
      }
      if (set && s.running && s.deltaMs != null) ds.push(s.deltaMs);
    });
    expect(ds.length).toBeGreaterThan(500);
    expect(Math.max(...ds.map(Math.abs))).toBeLessThan(10);
  });

  it('set before the track and the first fix; dropped when the circuit changes', () => {
    const src = record({ laps: 1, hz: 25 });
    const live = sim({ laps: 1, hz: 25 });
    const e = createTimingEngine();
    e.setReferenceLap({ fixes: src.fixes, lap: src.laps[0]! });
    // no track yet: projection comes from the first fix, then is replaced by setTrack
    e.push(live.fixes[0]!);
    e.setTrack(demo);
    const lap1 = inLap(drive(e, live.fixes.slice(1)), 1);
    expect(lap1.every((s) => s.deltaReference === 'reference')).toBe(true);

    e.setTrack(ovalTrack(0, 'other'));
    e.setTrack(demo);
    e.reset();
    const again = inLap(drive(e, live.fixes), 1);
    expect(again.every((s) => s.deltaMs == null && s.deltaReference == null)).toBe(true);
  });

  it('unusable references are ignored', () => {
    const src = record({ laps: 1, hz: 25 });
    const lap = src.laps[0]!;
    const p = makeProjection({ lat: demo.start.a.lat, lon: demo.start.a.lon });
    expect(buildReferenceTrace({ fixes: src.fixes, lap: { ...lap, endT: lap.startT } }, p)).toBe(
      null,
    );
    expect(buildReferenceTrace({ fixes: src.fixes, lap: { ...lap, startT: NaN } }, p)).toBeNull();
    // fixes that stop before the finish crossing
    const cut = src.fixes.filter((f) => f.t < lap.endT - 5000);
    expect(buildReferenceTrace({ fixes: cut, lap }, p)).toBeNull();
    // invalid samples and missing speed are tolerated
    const messy: GpsFix[] = src.fixes.map((f, i) =>
      i % 50 === 0 ? { ...f, lat: NaN } : { ...f, speed: null },
    );
    const tr = buildReferenceTrace({ fixes: messy, lap }, p);
    expect(tr).not.toBeNull();
    expect(tr!.ts[tr!.length - 1]).toBe(lap.endT - lap.startT);

    const e = createTimingEngine();
    e.setTrack(demo);
    e.setReferenceLap({ fixes: cut, lap });
    const lap1 = inLap(drive(e, sim({ laps: 1, hz: 25 }).fixes), 1);
    expect(lap1.every((s) => s.deltaMs == null)).toBe(true);
  });
});
