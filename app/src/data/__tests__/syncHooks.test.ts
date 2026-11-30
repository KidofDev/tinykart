/** Migration v2 (sync columns / tables) and markDirty calls from the repos. */
import { setDirtyListener } from '../dirty';
import { createKartsRepo, createSessionsRepo, createTracksRepo } from '../repos';
import { clearAll, migrate, MIGRATIONS } from '../schema';
import { createMemoryDb } from './nodeDb';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

afterEach(() => setDirtyListener(null));

it('v1 → v2 keeps the data and seeds updated_at', async () => {
  const db = createMemoryDb();
  await db.execAsync(MIGRATIONS[0]!);
  await db.execAsync('PRAGMA user_version = 1');
  await db.runAsync(
    "INSERT INTO sessions (id, started_at, ended_at, source) VALUES ('s1', 100, 900, 'phone')",
    [],
  );
  await db.runAsync("INSERT INTO karts (id, name, created_at) VALUES ('k1', 'Rotax', 50)", []);
  await migrate(db);
  expect(
    await db.getFirstAsync<{ u: number }>(
      "SELECT updated_at AS u FROM sessions WHERE id = 's1'",
      [],
    ),
  ).toEqual({ u: 900 });
  expect(
    await db.getFirstAsync<{ u: number }>("SELECT updated_at AS u FROM karts WHERE id = 'k1'", []),
  ).toEqual({ u: 50 });
  expect(await db.getAllAsync('SELECT * FROM sync_outbox', [])).toEqual([]);
  await clearAll(db);
});

it('repos mark every write dirty and bump updated_at', async () => {
  const db = createMemoryDb();
  await migrate(db);
  const get = async () => db;
  const calls: string[] = [];
  setDirtyListener((e, id, op) => calls.push(`${e}:${id}:${op}`));
  const sessions = createSessionsRepo(get);
  const tracks = createTracksRepo(get);
  const karts = createKartsRepo(get);
  await tracks.upsert({
    id: 't1',
    name: 'P',
    country: null,
    city: null,
    start: { a: { lat: 0, lon: 0 }, b: { lat: 0, lon: 0 } },
    direction: 0,
    splits: [],
    outline: null,
    lengthM: null,
    source: 'user',
    createdAt: 1,
    updatedAt: 1,
  });
  const s = {
    id: 's1',
    trackId: 't1',
    startedAt: 1,
    endedAt: null,
    source: 'phone' as const,
    lapCount: 0,
    bestLapMs: null,
    theoreticalBestMs: null,
    consistency: null,
    setup: {},
    name: null,
  };
  await sessions.create(s);
  const u0 = await db.getFirstAsync<{ u: number }>('SELECT updated_at AS u FROM sessions', []);
  await sessions.finish('s1', [], { ...s, endedAt: 2 });
  await sessions.rename('s1', 'Course');
  await sessions.updateSetup('s1', { notes: 'x' });
  const u1 = await db.getFirstAsync<{ u: number }>('SELECT updated_at AS u FROM sessions', []);
  expect(u1!.u).toBeGreaterThan(u0!.u);
  await karts.upsert({ id: 'k1', name: 'K', createdAt: 1 });
  await karts.remove('k1');
  await tracks.remove('t1');
  await sessions.remove('s1');
  expect(calls).toEqual([
    'track:t1:upsert',
    'session:s1:upsert',
    'session:s1:upsert',
    'session:s1:upsert',
    'session:s1:upsert',
    'kart:k1:upsert',
    'kart:k1:delete',
    'track:t1:delete',
    'session:s1:upsert',
    'session:s1:delete',
  ]);
});
