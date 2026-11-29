import type { Lap, TimingEvent } from '@chrono/timing-core';
import type { TFunction } from 'i18next';

import type { StoredSession } from '@/services/contracts';
import { DEFAULT_SETTINGS } from '@/stores/settings';

import { circlePath, decimate, domainOf, linePath, speedBucket, ticks } from '../charts/paths';
import { formatRunningClock } from '../common/clock';
import {
  delta,
  distance,
  lap,
  parseDecimal,
  speed,
  spokenDelta,
  spokenLap,
} from '../common/format';
import { buildAnnouncement } from '../live/announcer';
import { boundsOf, fitProjection, nearestIndex, speedRuns, toFeatureCollection } from '../map/geo';
import { bestValidLap, computeInsights, sectorTone } from '../sessions/analysis';

jest.mock('expo-speech', () => ({ speak: jest.fn() }));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success' },
}));

const mkLap = (n: number, timeMs: number, sectors: (number | null)[], valid = true): Lap => ({
  n,
  startT: n * 100000,
  endT: n * 100000 + timeMs,
  timeMs,
  distanceM: 900,
  sectorMs: sectors,
  maxSpeed: 25,
  minSpeed: 8,
  valid,
  fixRange: [0, 10],
});

describe('format', () => {
  it('formats laps and deltas with the contract formats', () => {
    expect(lap(83456)).toBe('1:23.46');
    expect(lap(59999, 3)).toBe('59.999');
    expect(lap(null)).toBe('--');
    expect(delta(-1234)).toBe('−1.23');
    expect(delta(0)).toBe('+0.00');
  });
  it('converts speed and distance units', () => {
    expect(speed(10, 'kmh')).toBe('36');
    expect(speed(10, 'mph')).toBe('22');
    expect(distance(871, 'kmh')).toBe('871 m');
    expect(distance(1500, 'kmh')).toBe('1.50 km');
    expect(distance(3218.7, 'mph')).toBe('2.00 mi');
  });
  it('makes TTS-friendly lap and delta strings', () => {
    expect(spokenLap(62_440, ',')).toBe('1 2,4');
    expect(spokenLap(48_960, '.')).toBe('49.0');
    expect(spokenDelta(-340, ',')).toBe('0,3');
  });
  it('running clock truncates instead of rounding', () => {
    expect(formatRunningClock(59_999)).toBe('59.99');
    expect(formatRunningClock(61_005)).toBe('1:01.00');
    expect(formatRunningClock(-5)).toBe('0.00');
  });
  it('parses user decimals', () => {
    expect(parseDecimal('2,5')).toBe(2.5);
    expect(parseDecimal(' ')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
  });
});

describe('chart paths', () => {
  it('computes a padded domain and a path', () => {
    const pts = [
      { x: 0, y: 10 },
      { x: 10, y: 20 },
    ];
    const d = domainOf([pts]);
    expect(d.x0).toBe(0);
    expect(d.x1).toBe(10);
    expect(d.y0).toBeLessThan(10);
    expect(d.y1).toBeGreaterThan(20);
    const p = linePath(pts, d, { w: 100, h: 50 });
    expect(p.startsWith('M0 ')).toBe(true);
    expect(p).toContain('L100 ');
  });
  it('includes zero when asked and breaks on non-finite points', () => {
    expect(
      domainOf(
        [
          [
            { x: 0, y: 5 },
            { x: 1, y: 6 },
          ],
        ],
        { yZero: true },
      ).y0,
    ).toBeLessThan(0);
    const p = linePath(
      [
        { x: 0, y: 0 },
        { x: 1, y: NaN },
        { x: 2, y: 1 },
      ],
      { x0: 0, x1: 2, y0: 0, y1: 1 },
      { w: 10, h: 10 },
    );
    expect(p.match(/M/g)).toHaveLength(2);
  });
  it('decimates, ticks, buckets and draws circles', () => {
    expect(decimate([...Array(1000).keys()], 100)).toHaveLength(101);
    expect(ticks(0, 100, 4)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(speedBucket(5, 0, 10, 5)).toBe(2);
    expect(speedBucket(10, 0, 10, 5)).toBe(4);
    expect(circlePath(10, 10, 5)).toMatch(/^M5 10a5 5/);
  });
});

describe('map geometry', () => {
  const pts = [
    { lat: 46.3, lon: 2.6 },
    { lat: 46.301, lon: 2.602 },
    { lat: 46.302, lon: 2.601 },
  ];
  it('fit projection round-trips taps', () => {
    const f = fitProjection(pts, 300, 200, 10);
    for (const p of pts) {
      const [x, y] = f.toXY(p);
      expect(x).toBeGreaterThanOrEqual(9.99);
      expect(x).toBeLessThanOrEqual(290.01);
      expect(y).toBeGreaterThanOrEqual(9.99);
      expect(y).toBeLessThanOrEqual(190.01);
      const back = f.toLatLon(x, y);
      expect(back.lat).toBeCloseTo(p.lat, 9);
      expect(back.lon).toBeCloseTo(p.lon, 9);
    }
  });
  it('splits a trace into connected speed runs', () => {
    const scale = ['a', 'b', 'c'];
    const runs = speedRuns(
      [
        { ...pts[0]!, speed: 1 },
        { ...pts[1]!, speed: 1 },
        { ...pts[2]!, speed: 10 },
      ],
      scale,
    );
    expect(runs.map((r) => r.color)).toEqual(['a', 'c']);
    expect(runs[1]!.points[0]).toEqual(runs[0]!.points[runs[0]!.points.length - 1]);
  });
  it('bounds, nearest point and GeoJSON', () => {
    expect(boundsOf(pts)).toEqual([2.6, 46.3, 2.602, 46.302]);
    expect(boundsOf([])).toBeNull();
    expect(nearestIndex(pts, { lat: 46.3019, lon: 2.6011 })).toBe(2);
    const fc = toFeatureCollection([{ points: pts, color: '#fff' }]);
    expect(fc.features[0]!.geometry.coordinates[0]).toEqual([2.6, 46.3]);
  });
});

describe('session analysis', () => {
  const laps = [
    mkLap(1, 52000, [17000, 18000, 17000]),
    mkLap(2, 50000, [16500, 17000, 16500]),
    mkLap(3, 50400, [16400, 17500, 16500]),
    mkLap(4, 49000, [16000, null, 16000], false),
  ];
  const session: StoredSession = {
    id: 's2',
    trackId: 't',
    startedAt: 2000,
    endedAt: 3000,
    source: 'replay',
    lapCount: laps.length,
    bestLapMs: 50000,
    theoreticalBestMs: null,
    consistency: null,
    setup: {},
    laps,
  };
  it('finds the best valid lap', () => {
    expect(bestValidLap(laps)?.n).toBe(2);
  });
  it('computes progression, record, theoretical and worst sector', () => {
    const prev = { ...session, id: 's1', startedAt: 1000, bestLapMs: 51000 };
    const ins = computeInsights(session, [prev]);
    expect(ins.progressionMs).toBe(-1000);
    expect(ins.previousBestMs).toBe(51000);
    expect(ins.isRecord).toBe(true);
    expect(ins.validLaps).toBe(3);
    expect(ins.theoreticalMs).toBe(16400 + 17000 + 16500);
    expect(ins.worstSector?.sectorIndex).toBe(1);
    const noPrev = computeInsights(session, []);
    expect(noPrev.progressionMs).toBeNull();
    expect(noPrev.isRecord).toBe(true);
  });
  it('classifies sector times', () => {
    expect(sectorTone(null, 1000)).toBe('missing');
    expect(sectorTone(1000, 1000)).toBe('best');
    expect(sectorTone(1080, 1000)).toBe('good');
    expect(sectorTone(1500, 1000)).toBe('slow');
  });
});

describe('voice announcements', () => {
  const t = ((k: string, o?: Record<string, unknown>) =>
    o ? `${k}:${JSON.stringify(o)}` : k) as unknown as TFunction;
  const lapEv = (isBest: boolean, deltaMs: number | null): TimingEvent => ({
    type: 'lap',
    t: 0,
    lap: mkLap(3, 62_440, [20000, 21000, 21440]),
    isBest,
    deltaMs,
  });
  it('announces best lap, time and delta', () => {
    const s = buildAnnouncement(lapEv(true, -300), DEFAULT_SETTINGS.voice, t, ',');
    expect(s).toBe('live:voice.bestLap. 1 2,4. live:voice.minus:{"value":"0,3"}');
  });
  it('respects settings', () => {
    expect(
      buildAnnouncement(lapEv(false, 200), { ...DEFAULT_SETTINGS.voice, enabled: false }, t, ','),
    ).toBeNull();
    expect(
      buildAnnouncement(lapEv(false, 200), { ...DEFAULT_SETTINGS.voice, lapTime: false }, t, ','),
    ).toBe('live:voice.plus:{"value":"0,2"}');
    const sector: TimingEvent = {
      type: 'sector',
      t: 0,
      lapN: 2,
      sectorIndex: 0,
      sectorMs: 17000,
      deltaMs: -120,
      isBest: true,
    };
    expect(buildAnnouncement(sector, DEFAULT_SETTINGS.voice, t, ',')).toBeNull();
    expect(
      buildAnnouncement(sector, { ...DEFAULT_SETTINGS.voice, sectors: true }, t, ','),
    ).toContain('sectorMinus');
  });
});
