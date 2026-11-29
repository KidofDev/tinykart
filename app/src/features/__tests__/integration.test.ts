/**
 * End-to-end without React: demo trace (real timing-core simulator) → live controller with the
 * real timing engine → SQLite repos (node:sqlite) → export / re-time.
 */
import type { GpsFix } from '@chrono/timing-core';

import { createSessionsRepo, createTracksRepo } from '@/data/repos';
import { migrate } from '@/data/schema';
import { createMemoryDb } from '@/data/__tests__/nodeDb';
import type { GpsSourceStatus, LocationHub } from '@/services/contracts';
import { annotateFixes, toCsv } from '@/services/export';
import { createLiveController } from '@/stores/liveSession';

import { buildDemoReplay, DEMO_LAPS, parseTraceFile } from '../simulator/trace';
import { retimeSession } from '../tracks/retime';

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
  const hub: LocationHub & { emit(f: GpsFix): void } = {
    start: async () => {},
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

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('simulator trace', () => {
  it('builds a deterministic demo replay', () => {
    const a = buildDemoReplay();
    const b = buildDemoReplay();
    expect(a.fixes.length).toBeGreaterThan(1000);
    expect(a.fixes[100]).toEqual(b.fixes[100]);
    expect(a.fixes.every((f, i) => i === 0 || f.t > a.fixes[i - 1]!.t)).toBe(true);
  });

  it('parses and validates {track, fixes} files', () => {
    const demo = buildDemoReplay();
    const parsed = parseTraceFile(
      JSON.stringify({ track: demo.track, fixes: demo.fixes.slice(0, 5) }),
    );
    expect(parsed.fixes).toHaveLength(5);
    expect(parsed.fixes[0]!.source).toBe('replay');
    expect(() => parseTraceFile('{"track":{}}')).toThrow();
    expect(() => parseTraceFile('not json')).toThrow();
  });
});

describe('live session with the real timing engine', () => {
  it('times the demo replay, stores fixes / laps and exports them', async () => {
    const { sessions, tracks } = await repos();
    const { track, fixes } = buildDemoReplay();
    await tracks.upsert(track);
    const hub = pushHub();
    let n = 0;
    const c = createLiveController({
      hub,
      sessions,
      tracks,
      newId: () => `id${++n}`,
      flushEveryMs: 1_000_000,
    });
    const laps: number[] = [];
    c.onEvent((e) => {
      if (e.type === 'lap') laps.push(e.lap.n);
    });
    const id = await c.start({ track });
    for (const f of fixes) hub.emit(f);
    const res = await c.stop();
    expect(res).not.toBeNull();
    expect(laps.length).toBeGreaterThanOrEqual(DEMO_LAPS - 1);
    expect(res!.summary.bestLapMs).toBeGreaterThan(30_000);
    expect(res!.summary.bestLapMs).toBeLessThan(80_000);

    const stored = await sessions.get(id);
    const storedFixes = await sessions.getFixes(id);
    expect(stored!.laps).toHaveLength(res!.laps.length);
    // fixRange indexes the stored fixes
    const last = stored!.laps[stored!.laps.length - 1]!;
    expect(last.fixRange[1]).toBeLessThan(storedFixes.length);
    const ann = annotateFixes(storedFixes, stored!.laps);
    expect(ann.some((a) => a.lap === 2 && a.sector != null)).toBe(true);
    expect(
      toCsv({ session: stored!, track, fixes: storedFixes, imu: [] }).trim().split('\n').length,
    ).toBe(storedFixes.length + 1);
    // sector count follows the track splits
    expect(last.sectorMs).toHaveLength(track.splits.length + 1);
  });

  it('auto-detects the track from the first fix', async () => {
    const { sessions, tracks } = await repos();
    const { track, fixes } = buildDemoReplay();
    await tracks.upsert(track);
    const hub = pushHub();
    let n = 0;
    const c = createLiveController({
      hub,
      sessions,
      tracks,
      newId: () => `id${++n}`,
      flushEveryMs: 1e6,
    });
    await c.start();
    hub.emit(fixes[0]!);
    await tick();
    await tick();
    expect(c.getSnapshot().track?.id).toBe(track.id);
    await c.cancel();
  });

  it('learns an unknown track by driving a lap', async () => {
    const { sessions, tracks } = await repos();
    const { fixes } = buildDemoReplay();
    const hub = pushHub();
    let n = 0;
    const c = createLiveController({
      hub,
      sessions,
      tracks,
      newId: () => `id${++n}`,
      flushEveryMs: 1e6,
    });
    await c.start({ learntTrackName: 'Appris' });
    for (const f of fixes) {
      hub.emit(f);
      if (c.getSnapshot().phase === 'locating') await tick();
    }
    await tick();
    const saved = await tracks.list();
    expect(saved).toHaveLength(1);
    expect(saved[0]!.name).toBe('Appris');
    const res = await c.stop();
    expect(res!.summary.trackId).toBe(saved[0]!.id);
    expect(res!.laps.length).toBeGreaterThanOrEqual(DEMO_LAPS - 3);
  });
});

describe('re-time a session against a new track', () => {
  it('creates laps for a session recorded without a track', async () => {
    const { sessions, tracks } = await repos();
    const { track, fixes } = buildDemoReplay();
    await sessions.create({
      id: 's',
      trackId: null,
      startedAt: 1,
      endedAt: 2,
      source: 'replay',
      lapCount: 0,
      bestLapMs: null,
      theoreticalBestMs: null,
      consistency: null,
      setup: {},
    });
    await sessions.appendFixes('s', fixes);
    await tracks.upsert(track);
    const summary = await retimeSession(sessions, 's', track);
    expect(summary?.trackId).toBe(track.id);
    expect(summary?.lapCount).toBeGreaterThanOrEqual(DEMO_LAPS - 1);
    expect((await sessions.get('s'))?.laps.length).toBe(summary?.lapCount);
  });
});
