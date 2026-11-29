import type { GpsFix, Lap, SessionSummary, Track } from '@chrono/timing-core';

import {
  clearAll,
  createKartsRepo,
  createSessionsRepo,
  createSettingsRepo,
  createTracksRepo,
  migrate,
  SCHEMA_VERSION,
} from '../index';
import type { SqlDb } from '../sql';
import { createMemoryDb } from './nodeDb';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

const track = (id: string, name = 'Piste'): Track => ({
  id,
  name,
  country: null,
  city: null,
  start: { a: { lat: 46, lon: 2 }, b: { lat: 46.0001, lon: 2 } },
  direction: 0,
  splits: [{ a: { lat: 46.001, lon: 2.001 }, b: { lat: 46.0011, lon: 2.001 } }],
  outline: [
    { lat: 46, lon: 2 },
    { lat: 46.001, lon: 2.001 },
  ],
  lengthM: 800,
  source: 'user',
  createdAt: 1,
  updatedAt: 2,
});

const session = (id: string, trackId: string | null, startedAt: number): SessionSummary => ({
  id,
  trackId,
  startedAt,
  endedAt: null,
  source: 'phone',
  lapCount: 0,
  bestLapMs: null,
  theoreticalBestMs: null,
  consistency: null,
  setup: {},
  name: null,
});

const fix = (t: number): GpsFix => ({
  t,
  lat: 46 + t * 1e-7,
  lon: 2,
  speed: 10,
  heading: 90,
  hAcc: 1.5,
  sats: 12,
  source: 'kartbox',
});

const lap = (n: number, timeMs: number, valid = true): Lap => ({
  n,
  startT: n * 1000,
  endT: n * 1000 + timeMs,
  timeMs,
  distanceM: 800,
  sectorMs: [timeMs / 2, null],
  maxSpeed: 20,
  minSpeed: 5,
  valid,
  fixRange: [n * 10, n * 10 + 9],
});

describe('data layer', () => {
  let db: SqlDb;
  const get = async () => db;
  beforeEach(async () => {
    db = createMemoryDb();
    await migrate(db);
  });

  it('migrates to the latest user_version and is idempotent', async () => {
    const v = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
    expect(v?.user_version).toBe(SCHEMA_VERSION);
    await expect(migrate(db)).resolves.toBe(SCHEMA_VERSION);
  });

  it('tracks: upsert, get, list, update, remove detaches sessions', async () => {
    const tracks = createTracksRepo(get);
    const sessions = createSessionsRepo(get);
    await tracks.upsert(track('b', 'Zèbre'));
    await tracks.upsert(track('a', 'alpha'));
    expect((await tracks.list()).map((t) => t.id)).toEqual(['a', 'b']);
    expect(await tracks.get('a')).toEqual(track('a', 'alpha'));
    await tracks.upsert({ ...track('a', 'Alpha 2'), direction: -1, updatedAt: 9 });
    const a = await tracks.get('a');
    expect(a?.name).toBe('Alpha 2');
    expect(a?.direction).toBe(-1);
    expect(a?.createdAt).toBe(1);
    await sessions.create(session('s1', 'a', 10));
    await tracks.remove('a');
    expect(await tracks.get('a')).toBeNull();
    expect((await sessions.get('s1'))?.trackId).toBeNull();
  });

  it('sessions: batched fixes keep order across batches, finish, list, records', async () => {
    const sessions = createSessionsRepo(get);
    await sessions.create(session('s1', 't1', 100));
    await sessions.create(session('s2', 't1', 200));
    await sessions.create(session('s3', 't2', 300));
    const fixes = Array.from({ length: 150 }, (_, i) => fix(i * 40));
    await sessions.appendFixes('s1', fixes.slice(0, 100));
    await sessions.appendFixes('s1', fixes.slice(100));
    await sessions.appendFixes('s1', []);
    const back = await sessions.getFixes('s1');
    expect(back).toHaveLength(150);
    expect(back[0]).toEqual({ ...fixes[0], alt: null, fixType: null });
    expect(back.map((f) => f.t)).toEqual(fixes.map((f) => f.t));

    // a fresh repo instance resumes indices from the DB
    const again = createSessionsRepo(get);
    await again.appendFixes('s1', [fix(99999)]);
    expect((await again.getFixes('s1')).at(-1)?.t).toBe(99999);

    await sessions.appendImu('s1', [
      { t: 1, ax: 0.1, ay: -0.2, az: 1 },
      { t: 2, ax: 0, ay: 0, az: 1, gz: 12 },
    ]);
    expect(await sessions.getImu('s1')).toEqual([
      { t: 1, ax: 0.1, ay: -0.2, az: 1 },
      { t: 2, ax: 0, ay: 0, az: 1, gz: 12 },
    ]);

    await sessions.finish('s1', [lap(1, 62000), lap(2, 60500)], {
      ...session('s1', 't1', 100),
      endedAt: 500,
      lapCount: 2,
      bestLapMs: 60500,
      theoreticalBestMs: 60000,
      consistency: 91,
    });
    await sessions.finish('s2', [lap(1, 59000, false), lap(2, 61000)], {
      ...session('s2', 't1', 200),
      lapCount: 2,
      bestLapMs: 61000,
    });
    await sessions.finish('s3', [lap(1, 45000)], { ...session('s3', 't2', 300), lapCount: 1 });

    const s1 = await sessions.get('s1');
    expect(s1?.laps).toEqual([lap(1, 62000), lap(2, 60500)]);
    expect(s1?.consistency).toBe(91);
    expect(s1?.endedAt).toBe(500);

    expect((await sessions.list()).map((s) => s.id)).toEqual(['s3', 's2', 's1']);
    expect((await sessions.list({ trackId: 't1' })).map((s) => s.id)).toEqual(['s2', 's1']);
    expect((await sessions.list({ limit: 1, offset: 1 })).map((s) => s.id)).toEqual(['s2']);

    const rec = await sessions.records();
    expect(rec).toEqual(
      expect.arrayContaining([
        { trackId: 't1', sessionId: 's1', lapN: 2, timeMs: 60500, at: 100 },
        { trackId: 't2', sessionId: 's3', lapN: 1, timeMs: 45000, at: 300 },
      ]),
    );
    expect(rec).toHaveLength(2);
  });

  it('sessions: setup, rename, remove cascades', async () => {
    const sessions = createSessionsRepo(get);
    await sessions.create(session('s1', null, 1));
    await sessions.appendFixes('s1', [fix(1), fix(2)]);
    await sessions.updateSetup('s1', { tyrePressureFrontBar: 0.8, weather: 'wet' });
    await sessions.rename('s1', '  Essais libres ');
    let s = await sessions.get('s1');
    expect(s?.setup).toEqual({ tyrePressureFrontBar: 0.8, weather: 'wet' });
    expect(s?.name).toBe('Essais libres');
    await sessions.rename('s1', '   ');
    s = await sessions.get('s1');
    expect(s?.name).toBeNull();
    await sessions.remove('s1');
    expect(await sessions.get('s1')).toBeNull();
    expect(await sessions.getFixes('s1')).toEqual([]);
  });

  it('karts and settings', async () => {
    const karts = createKartsRepo(get);
    const settings = createSettingsRepo(get);
    await karts.upsert({ id: 'k1', name: 'Rotax', createdAt: 1 });
    await karts.upsert({ id: 'k1', name: 'Rotax Max', engine: 'Rotax', createdAt: 1 });
    expect(await karts.list()).toEqual([
      { id: 'k1', name: 'Rotax Max', chassis: null, engine: 'Rotax', notes: null, createdAt: 1 },
    ]);
    await karts.remove('k1');
    expect(await karts.list()).toEqual([]);

    expect(await settings.get('x', { a: 1 })).toEqual({ a: 1 });
    await settings.set('x', { a: 2 });
    await settings.set('x', { a: 3 });
    expect(await settings.get('x', { a: 1 })).toEqual({ a: 3 });

    await clearAll(db);
    expect(await settings.get('x', null)).toBeNull();
  });
});
