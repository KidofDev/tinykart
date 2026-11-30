/** Fixes of the 3rd wave: helpers, stop failure, background option, record reference, GPX hAcc. */
import type { GpsFix, Lap } from '@chrono/timing-core';

import { createSessionsRepo, createTracksRepo } from '@/data/repos';
import { migrate } from '@/data/schema';
import { createMemoryDb } from '@/data/__tests__/nodeDb';
import type { GpsSourceStatus, LocationHub, SessionsRepo } from '@/services/contracts';
import { parseGpx, toGpx } from '@/services/export';
import { createLiveController } from '@/stores/liveSession';

import { statusErrorKey } from '../live/status';
import { gateLength, MIN_GATE_M } from '../map/geo';
import { defaultComparePair } from '../sessions/analysis';
import { buildDemoReplay } from '../simulator/trace';

const mkLap = (n: number, timeMs: number, valid = true): Lap => ({
  n,
  startT: 0,
  endT: timeMs,
  timeMs,
  distanceM: 900,
  sectorMs: [timeMs],
  maxSpeed: 20,
  minSpeed: 5,
  valid,
  fixRange: [0, 1],
});

function pushHub() {
  const fixLs = new Set<(f: GpsFix) => void>();
  const status: GpsSourceStatus = {
    kind: 'replay',
    state: 'active',
    rateHz: 10,
    quality: 'good',
    hAcc: 1,
    sats: 12,
    lostFrames: 0,
  };
  const starts: unknown[] = [];
  const hub: LocationHub & { emit(f: GpsFix): void; starts: unknown[] } = {
    starts,
    start: async (o) => {
      starts.push(o);
    },
    stop: async () => {},
    onFix: (cb) => {
      fixLs.add(cb);
      return () => fixLs.delete(cb);
    },
    onImu: () => () => {},
    onStatus: () => () => {},
    getStatus: () => status,
    emit: (f) => {
      for (const l of [...fixLs]) l(f);
    },
  };
  return hub;
}

async function repos() {
  const db = createMemoryDb();
  await migrate(db);
  const getDb = async () => db;
  return { sessions: createSessionsRepo(getDb), tracks: createTracksRepo(getDb) };
}

describe('helpers', () => {
  it('maps GPS status errors to texts', () => {
    const base: GpsSourceStatus = {
      kind: 'phone',
      state: 'error',
      rateHz: 0,
      quality: 'none',
      hAcc: null,
      sats: null,
      lostFrames: 0,
    };
    expect(statusErrorKey(undefined)).toBeNull();
    expect(statusErrorKey({ ...base, error: 'permissionDenied' })).toBe(
      'kartbox:gps.permissionDenied',
    );
    expect(statusErrorKey({ ...base, error: 'location unavailable' })).toBe(
      'kartbox:gps.unavailable',
    );
    expect(statusErrorKey({ ...base, state: 'active', error: 'backgroundUnavailable' })).toBe(
      'kartbox:gps.backgroundUnavailable',
    );
    expect(statusErrorKey({ ...base, state: 'active', error: 'other' })).toBeNull();
  });

  it('proposes valid laps for the comparison', () => {
    const laps = [mkLap(1, 70000, false), mkLap(2, 50000), mkLap(3, 51000)];
    expect(defaultComparePair(laps, null, null)).toEqual([2, 3]);
    expect(defaultComparePair(laps, laps[1]!, laps[1]!)).toEqual([2, 3]);
    expect(defaultComparePair(laps, laps[1]!, laps[0]!)).toEqual([2, 1]);
    expect(defaultComparePair([mkLap(1, 1, false), mkLap(2, 2, false)], null, null)).toEqual([
      1, 2,
    ]);
  });

  it('measures gates (lines under 5 m are refused)', () => {
    const a = { lat: 46.3, lon: 2.6 };
    expect(gateLength(a, { lat: 46.30001, lon: 2.6 })).toBeLessThan(MIN_GATE_M);
    expect(gateLength(a, { lat: 46.3001, lon: 2.6 })).toBeGreaterThan(MIN_GATE_M);
  });
});

describe('live controller (wave 3)', () => {
  it('passes the background setting to the hub at each start', async () => {
    const { sessions, tracks } = await repos();
    const hub = pushHub();
    let n = 0;
    const c = createLiveController({
      hub,
      sessions,
      tracks,
      newId: () => `i${++n}`,
      flushEveryMs: 1e9,
    });
    await c.start({ background: true });
    await c.cancel();
    await c.start();
    await c.cancel();
    expect(hub.starts).toEqual([
      expect.objectContaining({ background: true }),
      expect.objectContaining({ background: false }),
    ]);
  });

  it('a failed save keeps the session: stop throws, retry succeeds', async () => {
    const r = await repos();
    const { track, fixes } = buildDemoReplay();
    await r.tracks.upsert(track);
    let fail = true;
    const sessions: SessionsRepo = {
      ...r.sessions,
      finish: async (...a) => {
        if (fail) throw new Error('disk full');
        return r.sessions.finish(...a);
      },
    };
    const hub = pushHub();
    let n = 0;
    const c = createLiveController({
      hub,
      sessions,
      tracks: r.tracks,
      newId: () => `i${++n}`,
      flushEveryMs: 1e9,
    });
    const id = await c.start({ track });
    for (const f of fixes.slice(0, 2000)) hub.emit(f);
    await expect(c.stop()).rejects.toThrow('disk full');
    expect(c.getSnapshot().phase).toBe('error');
    fail = false;
    const res = await c.stop();
    expect(res?.sessionId).toBe(id);
    expect((await r.sessions.get(id))?.laps.length).toBe(res!.laps.length);
    expect((await r.sessions.getFixes(id)).length).toBeGreaterThan(0);
  });

  it('compares against the personal record of the track, then the session best', async () => {
    const { sessions, tracks } = await repos();
    const { track, fixes } = buildDemoReplay();
    await tracks.upsert(track);
    let n = 0;
    // 1st session: the record
    const hub1 = pushHub();
    const c1 = createLiveController({
      hub: hub1,
      sessions,
      tracks,
      newId: () => `a${++n}`,
      flushEveryMs: 1e9,
    });
    await c1.start({ track });
    for (const f of fixes) hub1.emit(f);
    const first = await c1.stop();
    expect(first!.summary.bestLapMs).not.toBeNull();
    expect((await sessions.records())[0]?.trackId).toBe(track.id);

    // 2nd session: delta against the record from the very first lap
    const hub2 = pushHub();
    const c2 = createLiveController({
      hub: hub2,
      sessions,
      tracks,
      newId: () => `b${++n}`,
      flushEveryMs: 1e9,
    });
    await c2.start({ track, deltaAgainst: 'record' });
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    const refs = new Set<string>();
    for (const f of fixes) {
      hub2.emit(f);
      const ref = c2.getSnapshot().state?.deltaReference;
      if (ref) refs.add(ref);
      if (c2.getSnapshot().laps.length === 0 && c2.getSnapshot().state?.running) {
        // before any session lap, only the record can give a delta
        if (ref) expect(ref).toBe('reference');
      }
    }
    expect(refs.has('reference')).toBe(true);
    await c2.cancel();

    // 'session' mode never uses the record
    const hub3 = pushHub();
    const c3 = createLiveController({
      hub: hub3,
      sessions,
      tracks,
      newId: () => `c${++n}`,
      flushEveryMs: 1e9,
    });
    await c3.start({ track, deltaAgainst: 'session' });
    await new Promise((r) => setTimeout(r, 0));
    const refs3 = new Set<string>();
    for (const f of fixes) {
      hub3.emit(f);
      const ref = c3.getSnapshot().state?.deltaReference;
      if (ref) refs3.add(ref);
    }
    expect(refs3.has('reference')).toBe(false);
    await c3.cancel();
  });
});

describe('GPX keeps hAcc and fix type', () => {
  it('round-trips hAcc / fixType', () => {
    const fixes: GpsFix[] = [0, 1, 2].map((i) => ({
      t: i * 40,
      lat: 46 + i * 1e-5,
      lon: 2,
      speed: 10,
      heading: 90,
      hAcc: 0.7 + i / 10,
      fixType: 3,
      source: 'kartbox',
    }));
    const gpx = toGpx({
      session: {
        id: 's',
        trackId: null,
        startedAt: 1_700_000_000_000,
        endedAt: null,
        source: 'kartbox',
        lapCount: 0,
        bestLapMs: null,
        theoreticalBestMs: null,
        consistency: null,
        setup: {},
        laps: [],
      },
      track: null,
      fixes,
      imu: [],
    });
    expect(gpx).toContain('xmlns:chrono=');
    const back = parseGpx(gpx);
    expect(back.fixes.map((f) => f.hAcc)).toEqual([0.7, 0.8, 0.9]);
    expect(back.fixes.every((f) => f.fixType === 3)).toBe(true);
  });
});
