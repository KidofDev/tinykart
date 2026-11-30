import type { GpsFix, Lap, LiveState, TimingEngine, TimingEvent, Track } from '@chrono/timing-core';

import { createSessionsRepo, createTracksRepo } from '@/data/repos';
import { migrate } from '@/data/schema';
import { createMemoryDb } from '@/data/__tests__/nodeDb';
import type { GpsSourceStatus, LocationHub } from '@/services/contracts';

import { createLiveController } from '../liveSession';

jest.mock('@chrono/timing-core', () => ({
  createTimingEngine: jest.fn(() => {
    throw new Error('not implemented');
  }),
  detectTrack: jest.fn((_p: unknown, tracks: { id: string }[]) => tracks[0] ?? null),
  gateFromHeading: jest.fn((c: { lat: number; lon: number }) => ({
    a: { lat: c.lat + 0.0001, lon: c.lon },
    b: { lat: c.lat - 0.0001, lon: c.lon },
  })),
  buildTrackFromFixes: jest.fn(
    (_f: unknown, o: { name: string; id: string; now: number }): Track => ({
      id: o.id,
      name: o.name,
      start: { a: { lat: 0, lon: 0 }, b: { lat: 1, lon: 1 } },
      direction: 0,
      splits: [{ a: { lat: 2, lon: 2 }, b: { lat: 3, lon: 3 } }],
      outline: [],
      source: 'user',
      createdAt: o.now,
      updatedAt: o.now,
    }),
  ),
  summarizeSession: jest.fn(() => {
    throw new Error('not implemented');
  }),
}));

/** Engine that completes a lap every `every` fixes. */
function fakeEngine(every = 5): TimingEngine {
  let fixes: GpsFix[] = [];
  let laps: Lap[] = [];
  let lapStart = 0;
  let track: Track | null = null;
  const state = (): LiveState => ({
    running: fixes.length > 0,
    lapN: laps.length + 1,
    lapElapsedMs: fixes.length ? fixes[fixes.length - 1]!.t - lapStart : 0,
    lapDistanceM: 0,
    currentSector: 0,
    deltaMs: null,
    deltaTrend: 0,
    predictedMs: null,
    lastLap: laps[laps.length - 1] ?? null,
    bestLap: laps.length ? laps.reduce((a, b) => (b.timeMs < a.timeMs ? b : a)) : null,
    bestSectorsMs: [],
    theoreticalBestMs: null,
    speed: null,
  });
  return {
    setTrack: (t) => {
      track = t;
    },
    reset: () => {
      fixes = [];
      laps = [];
    },
    push(f) {
      if (!track) throw new Error('no track');
      fixes.push(f);
      const ev: TimingEvent[] = [];
      if (fixes.length % every === 0) {
        const n = laps.length + 1;
        const lap: Lap = {
          n,
          startT: lapStart,
          endT: f.t,
          timeMs: f.t - lapStart,
          distanceM: 500,
          sectorMs: [f.t - lapStart],
          maxSpeed: 20,
          minSpeed: 5,
          valid: true,
          fixRange: [fixes.length - every, fixes.length - 1],
        };
        laps.push(lap);
        lapStart = f.t;
        ev.push({ type: 'lap', t: f.t, lap, isBest: n === 1, deltaMs: null });
      }
      return ev;
    },
    getState: state,
    getLaps: () => laps,
    getFixes: () => fixes,
    getDirection: () => 1,
  };
}

function manualHub() {
  const fixLs = new Set<(f: GpsFix) => void>();
  const statusLs = new Set<(s: GpsSourceStatus) => void>();
  const status: GpsSourceStatus = {
    kind: 'replay',
    state: 'active',
    rateHz: 10,
    quality: 'good',
    hAcc: 1,
    sats: 12,
    lostFrames: 0,
  };
  const hub: LocationHub & { emit(f: GpsFix): void } = {
    start: jest.fn(async () => {
      for (const l of statusLs) l(status);
    }),
    stop: jest.fn(async () => {}),
    onFix: (cb) => {
      fixLs.add(cb);
      return () => fixLs.delete(cb);
    },
    onImu: () => () => {},
    onStatus: (cb) => {
      statusLs.add(cb);
      return () => statusLs.delete(cb);
    },
    getStatus: () => status,
    emit: (f) => {
      for (const l of [...fixLs]) l(f);
    },
  };
  return hub;
}

const fix = (i: number, speed = 10): GpsFix => ({
  t: i * 1000,
  lat: 46 + i * 1e-5,
  lon: 2,
  speed,
  heading: 90,
  hAcc: 1,
  source: 'replay',
});

const track: Track = {
  id: 'tr1',
  name: 'Test',
  start: { a: { lat: 46, lon: 2 }, b: { lat: 46.001, lon: 2 } },
  direction: 0,
  splits: [],
  source: 'user',
  createdAt: 1,
  updatedAt: 1,
};

const live: { cancel(): Promise<void> }[] = [];
afterEach(async () => {
  for (const c of live.splice(0)) await c.cancel();
});

async function setup(createEngine: () => TimingEngine = () => fakeEngine(5)) {
  const db = createMemoryDb();
  await migrate(db);
  const getDb = async () => db;
  const sessions = createSessionsRepo(getDb);
  const tracks = createTracksRepo(getDb);
  const hub = manualHub();
  let id = 0;
  const c = createLiveController({
    hub,
    sessions,
    tracks,
    newId: () => `id${++id}`,
    now: () => 1_700_000_000_000,
    perfNow: () => 0,
    createEngine,
    flushEveryMs: 1_000_000,
  });
  live.push(c);
  return { c, hub, sessions, tracks };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('live session controller', () => {
  it('times laps on a given track, writes fixes in batches and saves the session', async () => {
    const { c, hub, sessions, tracks } = await setup();
    await tracks.upsert(track);
    const events: TimingEvent[] = [];
    c.onEvent((e) => events.push(e));
    const id = await c.start({ track });
    expect(c.getSnapshot().phase).toBe('timing');
    for (let i = 1; i <= 12; i++) hub.emit(fix(i));
    expect(events.filter((e) => e.type === 'lap')).toHaveLength(2);
    await c.flush();
    expect(await sessions.getFixes(id)).toHaveLength(12);
    const res = await c.stop();
    expect(res?.laps).toHaveLength(2);
    expect(res?.summary.bestLapMs).toBe(5000);
    const stored = await sessions.get(id);
    expect(stored?.laps).toHaveLength(2);
    expect(stored?.trackId).toBe('tr1');
    // direction learnt by the engine is saved on the track
    expect((await tracks.get('tr1'))?.direction).toBe(1);
    expect(hub.stop).toHaveBeenCalled();
  });

  it('detects the track from the first accurate fix and replays buffered fixes', async () => {
    const { c, hub, tracks } = await setup();
    await tracks.upsert(track);
    await c.start();
    expect(c.getSnapshot().phase).toBe('locating');
    hub.emit(fix(1));
    hub.emit(fix(2));
    await tick();
    await tick();
    expect(c.getSnapshot().phase).toBe('timing');
    expect(c.getSnapshot().track?.id).toBe('tr1');
    expect(c.getSnapshot().fixCount).toBe(2);
  });

  it('learns a new track: line at the first moving fix, track built after one lap', async () => {
    const { c, hub, tracks } = await setup();
    await c.start({ learntTrackName: 'Nouveau' });
    hub.emit(fix(1, 0)); // stationary
    await tick();
    await tick();
    expect(c.getSnapshot().phase).toBe('learning');
    hub.emit(fix(2, 0));
    expect(c.getSnapshot().phase).toBe('learning');
    hub.emit(fix(3, 12)); // moving → start line laid
    expect(c.getSnapshot().phase).toBe('timing');
    expect(c.getSnapshot().learnt).toBe(true);
    for (let i = 4; i <= 8; i++) hub.emit(fix(i));
    await tick();
    await tick();
    const saved = await tracks.list();
    expect(saved).toHaveLength(1);
    expect(saved[0]!.name).toBe('Nouveau');
    expect(saved[0]!.splits).toHaveLength(1);
    expect(c.getSnapshot().track?.splits).toHaveLength(1);
    const res = await c.stop();
    expect(res?.summary.trackId).toBe(saved[0]!.id);
  });

  it('deletes an empty session on stop', async () => {
    const { c, sessions } = await setup();
    const id = await c.start({ track });
    expect(await c.stop()).toBeNull();
    expect(await sessions.get(id)).toBeNull();
  });

  it('cancel removes the session and returns to idle', async () => {
    const { c, hub, sessions } = await setup();
    const id = await c.start({ track });
    hub.emit(fix(1));
    await c.cancel();
    expect(c.getSnapshot().phase).toBe('idle');
    expect(await sessions.get(id)).toBeNull();
  });

  it('refuses to start over a running session and leaves it untouched', async () => {
    const { c, hub, sessions } = await setup();
    const id = await c.start({ track });
    hub.emit(fix(1));
    await expect(c.start({ track })).rejects.toThrow('already running');
    expect(c.getSnapshot().sessionId).toBe(id);
    expect(c.getSnapshot().phase).toBe('timing');
    expect(await sessions.get(id)).not.toBeNull();
  });

  it('stays idle when the session row cannot be created', async () => {
    const { c, sessions } = await setup();
    jest.spyOn(sessions, 'create').mockRejectedValueOnce(new Error('disk full'));
    await expect(c.start({ track })).rejects.toThrow('disk full');
    expect(c.getSnapshot().phase).toBe('idle');
    expect(c.getSnapshot().sessionId).toBeNull();
  });

  describe('delta against the personal record', () => {
    async function recordThenRestart(trackUpdatedAt: number) {
      const refs: { fixes: readonly GpsFix[]; lap: Lap }[] = [];
      const { c, hub, sessions, tracks } = await setup(() => ({
        ...fakeEngine(5),
        setReferenceLap: jest.fn((r: { fixes: readonly GpsFix[]; lap: Lap } | null) => {
          if (r) refs.push(r);
        }),
      }));
      await tracks.upsert(track);
      const first = await c.start({ track });
      for (let i = 1; i <= 12; i++) hub.emit(fix(i));
      await c.stop();
      const saved = await sessions.get(first);
      const t2 = { ...track, updatedAt: trackUpdatedAt };
      await tracks.upsert(t2);
      await c.start({ track: t2 });
      for (let i = 0; i < 5 && refs.length === 0; i++) await tick();
      return { refs, saved };
    }

    it('keeps only the record lap and a 3 s run-up', async () => {
      const { refs, saved } = await recordThenRestart(1);
      expect(refs).toHaveLength(1);
      const { fixes, lap } = refs[0]!;
      const orig = saved!.laps.find((l) => l.n === lap.n)!;
      expect(fixes.length).toBeLessThan(12);
      expect(fixes.length).toBeLessThanOrEqual(orig.fixRange[1] - orig.fixRange[0] + 1 + 3 + 1);
      // same lap start fix after re-indexing
      expect(fixes[lap.fixRange[0]]!.t).toBe((orig.fixRange[0] + 1) * 1000);
      expect(fixes[0]!.t).toBeGreaterThanOrEqual(fixes[lap.fixRange[0]]!.t - 3000);
      expect(lap.fixRange[1]).toBeLessThan(fixes.length);
    });

    it('ignores a record timed before the track line was moved', async () => {
      const { refs } = await recordThenRestart(1_800_000_000_000);
      expect(refs).toHaveLength(0);
    });
  });
});
