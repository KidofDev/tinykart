/**
 * QA integration scenarios (no React, no native module):
 *  - 25 Hz fixture → ReplayGpsProvider → real LocationHub → live controller (real timing engine)
 *    → SQLite repos (node:sqlite): same laps as the engine alone, batched writes, no timer left,
 *    React bridge throttled (no store update per fix);
 *  - 30 simulated minutes at 25 Hz: complete storage, linear cost, listeners released;
 *  - stationary phone in the pits (learning mode) for 30 min: buffer stays bounded;
 *  - CSV / GPX exports valid and re-imported with identical laps.
 */
import {
  createTimingEngine,
  simulateSession,
  type GpsFix,
  type Lap,
  type Track,
} from '@chrono/timing-core';

import {
  createKartsRepo,
  createSessionsRepo,
  createSettingsRepo,
  createTracksRepo,
} from '@/data/repos';
import { migrate } from '@/data/schema';
import { createMemoryDb } from '@/data/__tests__/nodeDb';
import type { GpsSourceStatus, LocationHub, SessionsRepo } from '@/services/contracts';
import { createExporter, createImporter } from '@/services/export';
import { createLocationHub } from '@/services/gps/LocationHub';
import { createReplayGpsProvider } from '@/services/gps/ReplayGpsProvider';
import { setLiveController, useLiveStore } from '@/stores/live';
import { createLiveController } from '@/stores/liveSession';

import fixture from '../../../../packages/timing-core/fixtures/demo-25hz.json';

// stores/live imports the service registry (native modules): never reached in these tests
jest.mock('@/services/registry', () => ({
  getServices: () => {
    throw new Error('services are injected in this test');
  },
}));

const FIX25 = fixture as unknown as { track: Track; fixes: GpsFix[] };

async function makeRepos() {
  const db = createMemoryDb();
  await migrate(db);
  const getDb = async () => db;
  return {
    sessions: createSessionsRepo(getDb),
    tracks: createTracksRepo(getDb),
    karts: createKartsRepo(getDb),
    settings: createSettingsRepo(getDb),
  };
}

/** Wraps a SessionsRepo to count batched writes. */
function countingSessions(inner: SessionsRepo) {
  const calls = { appendFixes: 0, fixes: 0 };
  const repo: SessionsRepo = {
    ...inner,
    appendFixes: async (id, fixes) => {
      calls.appendFixes++;
      calls.fixes += fixes.length;
      return inner.appendFixes(id, fixes);
    },
  };
  return { repo, calls };
}

/** Synchronous hub driven by the test; exposes its listener count. */
function pushHub() {
  const fixLs = new Set<(f: GpsFix) => void>();
  const statusLs = new Set<(s: GpsSourceStatus) => void>();
  const status: GpsSourceStatus = {
    kind: 'phone',
    state: 'active',
    rateHz: 25,
    quality: 'good',
    hAcc: 1,
    sats: 12,
    lostFrames: 0,
  };
  const hub: LocationHub & { emit(f: GpsFix): void; listeners(): number } = {
    start: async () => {},
    stop: async () => {},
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
    listeners: () => fixLs.size + statusLs.size,
  };
  return hub;
}

const referenceLaps = (track: Track, fixes: readonly GpsFix[]): Lap[] => {
  const e = createTimingEngine();
  e.setTrack(track);
  for (const f of fixes) e.push(f);
  return e.getLaps();
};

describe('25 Hz replay → LocationHub → live controller → SQLite', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: 1_767_000_000_000 });
  });
  afterEach(() => {
    jest.useRealTimers();
    setLiveController(null);
  });

  it('times the fixture like the engine alone, writes in batches and leaves no timer', async () => {
    const repos = await makeRepos();
    const { repo: sessions, calls } = countingSessions(repos.sessions);
    const { track, fixes } = FIX25;
    await repos.tracks.upsert(track);
    const hub = createLocationHub({ replay: (src) => createReplayGpsProvider(src) });
    let n = 0;
    const c = createLiveController({
      hub,
      sessions,
      tracks: repos.tracks,
      newId: () => `qa${++n}`,
      flushEveryMs: 1000,
    });
    setLiveController(c);
    let storeUpdates = 0;
    const unsubStore = useLiveStore.subscribe(() => {
      storeUpdates++;
    });
    let fixEvents = 0;
    const unsubFix = hub.onFix(() => {
      fixEvents++;
    });

    const speed = 4;
    const id = await c.start({ track, replay: { fixes, speed } });
    const durationMs = (fixes[fixes.length - 1]!.t - fixes[0]!.t) / speed;
    for (let elapsed = 0; elapsed < durationMs + 2000; elapsed += 1000) {
      await jest.advanceTimersByTimeAsync(1000);
    }
    const res = await c.stop();
    unsubStore();
    unsubFix();

    // every fix reached the engine, on the recorded clock
    expect(fixEvents).toBe(fixes.length);
    const ref = referenceLaps(track, fixes);
    expect(ref.length).toBeGreaterThanOrEqual(3);
    expect(res).not.toBeNull();
    expect(res!.laps.map((l) => l.timeMs)).toEqual(ref.map((l) => l.timeMs));
    expect(res!.laps.map((l) => l.sectorMs)).toEqual(ref.map((l) => l.sectorMs));
    expect(res!.summary.bestLapMs).toBe(
      Math.min(...ref.filter((l) => l.valid).map((l) => l.timeMs)),
    );

    // storage complete and ordered
    const stored = await repos.sessions.getFixes(id);
    expect(stored).toHaveLength(fixes.length);
    expect(stored.every((f, i) => i === 0 || f.t > stored[i - 1]!.t)).toBe(true);
    expect((await repos.sessions.get(id))!.laps).toHaveLength(ref.length);

    // batched writes: about one per second of session, never one per fix
    expect(calls.fixes).toBe(fixes.length);
    expect(calls.appendFixes).toBeLessThanOrEqual(Math.ceil(durationMs / 1000) + 3);
    expect(calls.fixes / calls.appendFixes).toBeGreaterThan(50);

    // React bridge throttled: far fewer store updates than fixes. The exact ~10 Hz is checked
    // with real timers in stores/__tests__/qa.bridge.test.ts (async fake timers let two
    // throttle windows overlap, hence the looser bound here).
    expect(storeUpdates).toBeLessThan(fixes.length / 4);

    // nothing keeps running after stop (replay timer, hub supervisor, flush interval)
    await jest.advanceTimersByTimeAsync(500);
    expect(jest.getTimerCount()).toBe(0);
    expect(hub.getSnapshot().running).toBe(false);
  });
});

describe('long sessions (memory / CPU bounded)', () => {
  it('handles 30 simulated minutes at 25 Hz with complete storage and released listeners', async () => {
    const repos = await makeRepos();
    const { repo: sessions, calls } = countingSessions(repos.sessions);
    const track = FIX25.track;
    await repos.tracks.upsert(track);
    const lapTimeMs = 50_000;
    const fixes = simulateSession({
      track,
      laps: 36,
      hz: 25,
      lapTimeMs,
      noiseM: 0.5,
      seed: 11,
    });
    expect(fixes.length).toBeGreaterThanOrEqual(25 * 60 * 30 * 0.95);
    const hub = pushHub();
    let n = 0;
    const c = createLiveController({
      hub,
      sessions,
      tracks: repos.tracks,
      newId: () => `long${++n}`,
      flushEveryMs: 1e9,
    });
    const id = await c.start({ track });
    let snapshots = 0;
    const unsub = c.subscribe(() => {
      snapshots++;
    });
    const t0 = Date.now();
    for (let i = 0; i < fixes.length; i++) {
      hub.emit(fixes[i]!);
      if (i % 25 === 24) await c.flush(); // one batch per simulated second
    }
    const res = await c.stop();
    const cpuMs = Date.now() - t0;
    unsub();

    expect(res!.laps.length).toBeGreaterThanOrEqual(34);
    expect(
      res!.laps.filter((l) => l.valid).every((l) => Math.abs(l.timeMs - lapTimeMs) < 3000),
    ).toBe(true);
    expect(await repos.sessions.getFixes(id)).toHaveLength(fixes.length);
    expect(calls.fixes).toBe(fixes.length);
    // the snapshot does not carry the fix history (only counters and laps)
    const snap = c.getSnapshot();
    expect(snap.fixCount).toBe(fixes.length);
    expect(JSON.stringify(snap).length).toBeLessThan(200_000);
    expect(snapshots).toBeGreaterThanOrEqual(fixes.length); // one controller event per fix…
    // …which must stay cheap: 45 000 fixes in well under the 25 Hz real-time budget
    expect(cpuMs).toBeLessThan(30 * 60 * 1000 * 0.02);
    // every hub subscription released by stop()
    expect(hub.listeners()).toBe(0);
  }, 60_000);

  it('keeps the learning buffer bounded while the phone sits still for 30 min', async () => {
    const repos = await makeRepos();
    const hub = pushHub();
    let n = 0;
    const c = createLiveController({
      hub,
      sessions: repos.sessions,
      tracks: repos.tracks,
      newId: () => `pit${++n}`,
      flushEveryMs: 1e9,
    });
    await c.start({ learntTrackName: 'Pit' });
    const base = {
      lat: 46.2,
      lon: 2.2,
      speed: 0,
      heading: null,
      hAcc: 3,
      source: 'phone' as const,
    };
    hub.emit({ ...base, t: 0 });
    // let track detection settle (no saved track → learning)
    for (let i = 0; i < 5; i++) await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(c.getSnapshot().phase).toBe('learning');
    const count = 25 * 60 * 30;
    const t0 = Date.now();
    for (let i = 1; i < count; i++) hub.emit({ ...base, t: i * 40 });
    const cpuMs = Date.now() - t0;
    // unbounded buffer + findIndex per fix would be quadratic (~1e9 steps)
    expect(cpuMs).toBeLessThan(5000);
    expect(c.getSnapshot().phase).toBe('learning');
    expect(c.getSnapshot().fixCount).toBe(0);
    // nothing timed: the session is discarded
    expect(await c.stop()).toBeNull();
    expect(hub.listeners()).toBe(0);
  }, 30_000);
});

describe('exports re-imported identically (real engine)', () => {
  it('CSV and GPX are valid and give back the same laps', async () => {
    const repos = await makeRepos();
    const track = FIX25.track;
    await repos.tracks.upsert(track);
    const hub = pushHub();
    let n = 0;
    const c = createLiveController({
      hub,
      sessions: repos.sessions,
      tracks: repos.tracks,
      newId: () => `exp${++n}`,
      flushEveryMs: 1e9,
    });
    const id = await c.start({ track });
    for (const f of FIX25.fixes) hub.emit(f);
    const res = await c.stop();
    expect(res!.laps.length).toBeGreaterThanOrEqual(3);

    const files = new Map<string, string>();
    const exporter = createExporter({
      ...repos,
      writeFile: async (name, content) => {
        files.set(name, content);
        return name;
      },
    });
    const importer = createImporter({
      ...repos,
      readFile: async (uri) => files.get(uri)!,
      newId: () => `imp${++n}`,
      now: () => 1_767_000_000_000,
    });

    // ---- CSV ----
    const csvName = await exporter.exportSession(id, 'csv');
    expect(csvName).toMatch(/\.csv$/);
    const csv = files.get(csvName)!;
    const lines = csv.trim().split(/\r?\n/);
    expect(lines).toHaveLength(FIX25.fixes.length + 1);
    const header = lines[0]!.split(',');
    expect(header.some((h) => /lat/i.test(h))).toBe(true);
    expect(lines.slice(1).every((l) => l.split(',').length === header.length)).toBe(true);

    // ---- GPX ----
    const gpxName = await exporter.exportSession(id, 'gpx');
    expect(gpxName).toMatch(/\.gpx$/);
    const gpx = files.get(gpxName)!;
    expect(gpx.startsWith('<?xml')).toBe(true);
    expect(gpx).toMatch(/<gpx[^>]*version="1\.1"/);
    expect(gpx).toMatch(/xmlns="http:\/\/www\.topografix\.com\/GPX\/1\/1"/);
    const pts = gpx.match(/<trkpt\b/g) ?? [];
    expect(pts).toHaveLength(FIX25.fixes.length);
    const opened = (gpx.match(/<trkpt\b[^>]*[^/]>/g) ?? []).length;
    expect((gpx.match(/<\/trkpt>/g) ?? []).length).toBe(opened);
    expect((gpx.match(/<trkseg>/g) ?? []).length).toBe((gpx.match(/<\/trkseg>/g) ?? []).length);
    expect(gpx.trim().endsWith('</gpx>')).toBe(true);

    // ---- re-import: same fixes, laps re-timed identically ----
    for (const name of [csvName, gpxName]) {
      const newId = await importer.importFile(name);
      const back = await repos.sessions.get(newId);
      expect(back!.trackId).toBe(track.id);
      const backFixes = await repos.sessions.getFixes(newId);
      expect(backFixes).toHaveLength(FIX25.fixes.length);
      expect(Math.abs(backFixes[100]!.lat - FIX25.fixes[100]!.lat)).toBeLessThan(1e-6);
      expect(back!.laps).toHaveLength(res!.laps.length);
      back!.laps.forEach((l, i) => {
        // export precision: ms for CSV, ms ISO times for GPX
        // CSV keeps hAcc: identical to the ms. GPX drops hAcc (Kalman weight in the engine):
        // up to ~20 ms drift, reported in .team/BUGS.md.
        const tol = name.endsWith('.csv') ? 2 : 25;
        expect(Math.abs(l.timeMs - res!.laps[i]!.timeMs)).toBeLessThanOrEqual(tol);
      });
    }
  });
});
