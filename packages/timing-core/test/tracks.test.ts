import { buildTrackFromFixes, detectTrack, distanceM, type GpsFix } from '../src';
import { demo, ORIGIN, ovalTrack, runEngine, sim } from './helpers';

describe('detectTrack', () => {
  const far = { ...ovalTrack(1, 'far'), outline: null };
  far.start = {
    a: { lat: ORIGIN.lat + 1, lon: ORIGIN.lon },
    b: { lat: ORIGIN.lat + 1, lon: ORIGIN.lon + 0.0002 },
  };
  it('finds the nearest track within the radius', () => {
    expect(detectTrack(ORIGIN, [far, demo])?.id).toBe('demo');
    expect(detectTrack({ lat: ORIGIN.lat + 0.999, lon: ORIGIN.lon }, [demo, far])?.id).toBe('far');
    expect(detectTrack({ lat: ORIGIN.lat + 0.5, lon: ORIGIN.lon }, [demo, far])).toBeNull();
    expect(detectTrack(ORIGIN, [])).toBeNull();
  });
  it('uses the outline, not only the start line', () => {
    // a point near the far end of the outline but > 50 m from the start line
    const p = demo.outline![Math.floor(demo.outline!.length / 2)]!;
    expect(distanceM(p, ORIGIN)).toBeGreaterThan(50);
    expect(detectTrack(p, [demo], 20)?.id).toBe('demo');
    expect(detectTrack(p, [{ ...demo, outline: null }], 20)).toBeNull();
  });
});

describe('buildTrackFromFixes', () => {
  it('builds a usable track from one driven lap', () => {
    const r = sim({ laps: 2, hz: 25 });
    // start index: first fix after the first true crossing
    const startIdx = r.fixes.findIndex((f) => f.t >= (r.crossings[0] as number));
    const t = buildTrackFromFixes(r.fixes, { name: 'Mine', id: 'u1', now: 42, startIdx });
    expect(t).toMatchObject({ id: 'u1', name: 'Mine', direction: 1, source: 'user' });
    expect(t.createdAt).toBe(42);
    expect(t.splits).toHaveLength(2);
    expect(Math.abs(t.lengthM! - r.lapLengthM)).toBeLessThan(5);
    // outline ≈ 1 point / 5 m
    expect(t.outline!.length).toBeGreaterThan(r.lapLengthM / 6);
    expect(t.outline!.length).toBeLessThan(r.lapLengthM / 4);
    expect(distanceM(t.start.a, t.start.b)).toBeCloseTo(30, 1);
    // timing with the new track gives the same lap times
    const res = runEngine(t, r.fixes);
    expect(res.laps.length).toBeGreaterThanOrEqual(1);
    expect(res.laps[0]!.valid).toBe(true);
    expect(Math.abs(res.laps[0]!.timeMs - 48000)).toBeLessThan(2);
    // sectors roughly equal in distance → each sector a sensible share of the lap
    for (const s of res.laps[0]!.sectorMs) expect(s as number).toBeGreaterThan(8000);
  });

  it('defaults, custom split count, no closing loop', () => {
    const r = sim({ laps: 1, hz: 5 });
    const part = r.fixes.slice(0, 60);
    const t = buildTrackFromFixes(part, { name: 'x', id: 'x', now: 0, splitCount: 0 });
    expect(t.splits).toHaveLength(0);
    expect(t.lengthM).toBeGreaterThan(0);
    const t3 = buildTrackFromFixes(r.fixes, { name: 'x', id: 'x', now: 0, splitCount: 3 });
    expect(t3.splits).toHaveLength(3);
  });

  it('course from positions when heading is missing or slow', () => {
    const r = sim({ laps: 1, hz: 5 });
    const fixes: GpsFix[] = r.fixes.map((f) => ({ ...f, heading: null, speed: null }));
    const t = buildTrackFromFixes(fixes, { name: 'x', id: 'x', now: 0, startIdx: 40 });
    const res = runEngine(t, r.fixes);
    expect(res.events.some((e) => e.type === 'start')).toBe(true);
    // stationary fixes only: falls back to the (null → 0) heading
    const still = [0, 1, 2].map((k) => ({ ...r.fixes[0]!, t: k * 100, heading: null }));
    expect(() => buildTrackFromFixes(still, { name: 'x', id: 'x', now: 0 })).not.toThrow();
  });

  it('throws without enough fixes', () => {
    const r = sim({ laps: 1, hz: 1 });
    expect(() =>
      buildTrackFromFixes(r.fixes.slice(0, 2), { name: 'x', id: 'x', now: 0 }),
    ).toThrow();
    expect(() =>
      buildTrackFromFixes(r.fixes.slice(0, 10), { name: 'x', id: 'x', now: 0, startIdx: 8 }),
    ).toThrow();
  });
});
