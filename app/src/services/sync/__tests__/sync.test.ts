/**
 * Sync engine over a real SQLite schema (node:sqlite) and an in-memory server that applies the
 * same last-writer-wins rule as `sync_upsert`: offline queue surviving a restart, LWW both ways,
 * tombstones, resumable import, no sync during a Live session, account switch.
 */
import type { GpsFix, Lap, SessionSummary, Track } from '@chrono/timing-core';

import { createKartsRepo, createSessionsRepo, createTracksRepo } from '@/data/repos';
import { setDirtyListener } from '@/data/dirty';
import { migrate } from '@/data/schema';
import type { SqlDb } from '@/data/sql';
import { createMemoryDb } from '@/data/__tests__/nodeDb';
import type { AuthState, PilotProfile, SyncEntity } from '@/services/contracts';

import { base64ToBytes, bytesToBase64, packJson, unpackJson } from '../codec';
import {
  createSyncEngine,
  SyncError,
  type Cursor,
  type ProfileSnapshot,
  type SupabaseSyncService,
  type SyncBackend,
  type SyncHost,
} from '../engine';
import { PROFILE_ID, type PushRecord, type RemoteRow, type SessionPayload } from '../local';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

// ---------------------------------------------------------------- fake server (LWW like sync_upsert)
interface ServerRow {
  entity: SyncEntity;
  id: string;
  payload: Record<string, unknown>;
  updatedAt: number;
  deletedAt: number | null;
  serverUpdatedAt: string;
}

class FakeServer implements SyncBackend {
  rows = new Map<string, ServerRow>();
  pushes: PushRecord[] = [];
  clock = 0;
  /** throw a network error on the next N pushes / after N successful pushes */
  failAfter: number | null = null;
  offline = false;

  private stamp() {
    this.clock += 1;
    return `2026-11-30T10:00:00.${String(this.clock).padStart(6, '0')}+00:00`;
  }

  /** a write made by "another phone" */
  remoteWrite(r: Omit<ServerRow, 'serverUpdatedAt'>) {
    this.rows.set(`${r.entity}:${r.id}`, { ...r, serverUpdatedAt: this.stamp() });
  }

  async push(r: PushRecord) {
    if (this.offline) throw new SyncError('network');
    if (this.failAfter != null) {
      if (this.failAfter <= 0) throw new SyncError('network', 'Network request failed');
      this.failAfter -= 1;
    }
    this.pushes.push(r);
    const key = `${r.entity}:${r.id}`;
    const cur = this.rows.get(key);
    if (cur && !(cur.updatedAt < r.updatedAt)) return false;
    const dead = r.deletedAt != null;
    let payload = dead ? {} : r.payload;
    if (!dead && r.entity === 'session' && cur && payload.fixesGz == null) {
      payload = { ...payload, fixesGz: cur.payload.fixesGz, imuGz: cur.payload.imuGz };
    }
    this.rows.set(key, {
      entity: r.entity,
      id: r.id,
      payload,
      updatedAt: r.updatedAt,
      deletedAt: r.deletedAt,
      serverUpdatedAt: this.stamp(),
    });
    return true;
  }

  async pull(entity: SyncEntity, cursor: Cursor | null, limit: number): Promise<RemoteRow[]> {
    if (this.offline) throw new SyncError('network');
    return [...this.rows.values()]
      .filter((r) => r.entity === entity)
      .filter(
        (r) =>
          !cursor ||
          r.serverUpdatedAt > cursor.at ||
          (r.serverUpdatedAt === cursor.at && r.id > cursor.id),
      )
      .sort((a, b) =>
        a.serverUpdatedAt === b.serverUpdatedAt
          ? a.id.localeCompare(b.id)
          : a.serverUpdatedAt.localeCompare(b.serverUpdatedAt),
      )
      .slice(0, limit)
      .map((r) => ({
        entity,
        id: r.id,
        updatedAt: r.updatedAt,
        deletedAt: r.deletedAt,
        serverUpdatedAt: r.serverUpdatedAt,
        data:
          entity === 'session'
            ? {
                trackId: r.payload.trackId ?? null,
                startedAt: r.payload.startedAt,
                summary: r.payload.summary,
              }
            : r.payload,
      }));
  }

  async sessionDetail(id: string) {
    const r = this.rows.get(`session:${id}`)!;
    const p = r.payload as unknown as SessionPayload;
    return { laps: p.laps ?? [], fixesGz: p.fixesGz, imuGz: p.imuGz };
  }

  async exportAll() {
    return { sessions: [...this.rows.values()].filter((r) => r.entity === 'session') };
  }

  get(entity: SyncEntity, id: string) {
    return this.rows.get(`${entity}:${id}`);
  }
}

// ---------------------------------------------------------------- fixtures
const track = (id: string, updatedAt = 2): Track => ({
  id,
  name: `Piste ${id}`,
  country: null,
  city: null,
  start: { a: { lat: 46, lon: 2 }, b: { lat: 46.0001, lon: 2 } },
  direction: 0,
  splits: [],
  outline: null,
  lengthM: 800,
  source: 'user',
  createdAt: 1,
  updatedAt,
});

const summary = (id: string, trackId: string | null = 't1'): SessionSummary => ({
  id,
  trackId,
  startedAt: 1000,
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
  alt: null,
  sats: 12,
  fixType: null,
  source: 'phone',
});

const lap: Lap = {
  n: 1,
  startT: 0,
  endT: 60000,
  timeMs: 60000,
  distanceM: 800,
  sectorMs: [30000, null],
  maxSpeed: 20,
  minSpeed: 5,
  valid: true,
  fixRange: [0, 2],
};

interface Harness {
  db: SqlDb;
  engine: SupabaseSyncService;
  server: FakeServer;
  host: SyncHost & { live: boolean; profile: ProfileSnapshot; applied: ProfileSnapshot[] };
  auth: { state: AuthState; set(s: AuthState): void };
  repos: {
    sessions: ReturnType<typeof createSessionsRepo>;
    tracks: ReturnType<typeof createTracksRepo>;
    karts: ReturnType<typeof createKartsRepo>;
  };
}

const signedIn = (id = 'u1'): AuthState => ({
  status: 'signedIn',
  user: { id, email: 'p@x.fr', emailVerified: true, providers: ['email'], createdAt: 0 },
});

function makeEngine(db: SqlDb, server: FakeServer, user = 'u1'): Harness {
  const profile: PilotProfile = {
    firstName: '',
    level: null,
    kartType: null,
    category: '',
    updatedAt: 0,
  };
  const authListeners = new Set<(s: AuthState) => void>();
  const auth = {
    state: signedIn(user),
    set(s: AuthState) {
      auth.state = s;
      for (const l of authListeners) l(s);
    },
  };
  const host = {
    live: false,
    profile: { profile, units: 'kmh' } as ProfileSnapshot,
    applied: [] as ProfileSnapshot[],
    isLiveActive: () => host.live,
    getProfile: () => host.profile,
    applyProfile: async (p: ProfileSnapshot) => {
      host.applied.push(p);
      host.profile = p;
    },
    onAppState: () => () => {},
    onProfileChange: () => () => {},
    writeFile: async (name: string, content: string) => `file:///cache/${name}#${content.length}`,
    setDirtyListener,
  };
  const engine = createSyncEngine({
    getDb: async () => db,
    backend: server,
    auth: {
      getState: () => auth.state,
      onChange: (cb) => {
        authListeners.add(cb);
        return () => authListeners.delete(cb);
      },
    },
    host,
    debounceMs: 60_000,
    intervalMs: 3_600_000,
  });
  const get = async () => db;
  return {
    db,
    engine,
    server,
    host,
    auth,
    repos: {
      sessions: createSessionsRepo(get),
      tracks: createTracksRepo(get),
      karts: createKartsRepo(get),
    },
  };
}

/** let fire-and-forget queue writes land */
const flush = async (e: SupabaseSyncService) => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  await e.localOnlyCount();
};

async function freshDb() {
  const db = createMemoryDb();
  await migrate(db);
  return db;
}

async function recordSession(h: Harness, id: string, nFixes = 3) {
  await h.repos.sessions.create(summary(id));
  await h.repos.sessions.appendFixes(
    id,
    Array.from({ length: nFixes }, (_, i) => fix(i * 100)),
  );
  await h.repos.sessions.finish(id, [lap], {
    ...summary(id),
    endedAt: 70000,
    lapCount: 1,
    bestLapMs: 60000,
  });
}

let harnesses: Harness[] = [];
const track_ = (h: Harness) => {
  harnesses.push(h);
  return h;
};
afterEach(() => {
  for (const h of harnesses) h.engine.stop();
  harnesses = [];
  setDirtyListener(null);
});

// ---------------------------------------------------------------- tests
describe('codec', () => {
  it('round-trips base64 and gzip JSON', () => {
    const bytes = Uint8Array.from({ length: 300 }, (_, i) => (i * 37) % 256);
    for (const n of [0, 1, 2, 3, 299, 300]) {
      const b = bytes.subarray(0, n);
      expect(Array.from(base64ToBytes(bytesToBase64(b)))).toEqual(Array.from(b));
    }
    expect(bytesToBase64(new TextEncoder().encode('Kart!'))).toBe('S2FydCE=');
    const v = { rows: [[1, 46.1, 2.2, null, 'kartbox']], name: 'Été' };
    expect(unpackJson(packJson(v))).toEqual(v);
  });
});

describe('sync engine', () => {
  it('offline queue survives a restart, then uploads with gzip fixes', async () => {
    const db = await freshDb();
    const server = new FakeServer();
    server.offline = true;
    const a = track_(makeEngine(db, server));
    a.engine.start();
    await a.repos.tracks.upsert(track('t1'));
    await recordSession(a, 's1');
    await flush(a.engine);
    await a.engine.syncNow();
    expect(a.engine.getStatus().state).toBe('offline');
    expect(a.engine.getStatus().pending).toBe(2);
    a.engine.stop();

    // app killed and restarted: a new engine on the same database
    server.offline = false;
    const b = track_(makeEngine(db, server));
    await b.engine.syncNow();
    expect(b.engine.getStatus()).toMatchObject({ state: 'idle', pending: 0 });
    expect(b.engine.getStatus().lastSyncedAt).not.toBeNull();
    const s = server.get('session', 's1')!;
    const payload = s.payload as unknown as SessionPayload;
    expect(payload.summary).toMatchObject({ id: 's1', lapCount: 1, bestLapMs: 60000 });
    expect(payload.laps).toEqual([lap]);
    const fixes = unpackJson<{ rows: unknown[][] }>(payload.fixesGz!);
    expect(fixes.rows).toHaveLength(3);
    expect(server.get('track', 't1')?.payload).toMatchObject({ name: 'Piste t1' });
    expect(await b.engine.localOnlyCount()).toEqual({ sessions: 0, tracks: 0 });

    // a rename re-sends the summary but not the fixes (sent once)
    b.engine.start();
    await b.repos.sessions.rename('s1', 'Essais');
    await flush(b.engine);
    await b.engine.syncNow();
    expect(b.engine.getStatus().pending).toBe(0);
    const last = server.pushes.at(-1)!;
    expect(last.payload.fixesGz).toBeUndefined();
    expect((server.get('session', 's1')!.payload as unknown as SessionPayload).fixesGz).toBe(
      payload.fixesGz,
    );
  });

  it('pulls a session from another phone with its trace (remote newer wins)', async () => {
    const server = new FakeServer();
    const other = track_(makeEngine(await freshDb(), server));
    other.engine.start();
    await other.repos.tracks.upsert(track('t1'));
    await recordSession(other, 's1', 5);
    await flush(other.engine);
    await other.engine.syncNow();
    other.engine.stop();

    const me = track_(makeEngine(await freshDb(), server));
    await me.engine.syncNow();
    const s = await me.repos.sessions.get('s1');
    expect(s).toMatchObject({ id: 's1', lapCount: 1, laps: [lap] });
    expect(await me.repos.sessions.getFixes('s1')).toHaveLength(5);
    expect(await me.repos.tracks.get('t1')).toMatchObject({ name: 'Piste t1' });
    // pulled rows are not re-uploaded nor offered for import
    expect(me.engine.getStatus().pending).toBe(0);
    expect(await me.engine.localOnlyCount()).toEqual({ sessions: 0, tracks: 0 });
  });

  it('last writer wins in both directions', async () => {
    const server = new FakeServer();
    const h = track_(makeEngine(await freshDb(), server));
    h.engine.start();
    await h.repos.tracks.upsert(track('t1', 100));
    await h.repos.tracks.upsert(track('t2', 100));
    await flush(h.engine);
    await h.engine.syncNow();

    // remote newer (another phone renamed t1 at 200) → applied locally
    server.remoteWrite({
      entity: 'track',
      id: 't1',
      payload: { ...track('t1', 200), name: 'Renommée ailleurs' },
      updatedAt: 200,
      deletedAt: null,
    });
    // remote OLDER than our local edit of t2 (local 300, remote 150) → local kept, then pushed
    await h.repos.tracks.upsert({ ...track('t2', 300), name: 'Mon nom' });
    server.remoteWrite({
      entity: 'track',
      id: 't2',
      payload: { ...track('t2', 150), name: 'Vieux nom' },
      updatedAt: 150,
      deletedAt: null,
    });
    await flush(h.engine);
    await h.engine.syncNow();
    expect((await h.repos.tracks.get('t1'))?.name).toBe('Renommée ailleurs');
    expect((await h.repos.tracks.get('t2'))?.name).toBe('Mon nom');
    expect(server.get('track', 't2')).toMatchObject({ updatedAt: 300 });

    // an older local push is refused by the server
    expect(
      await server.push({
        entity: 'track',
        id: 't1',
        payload: {},
        updatedAt: 150,
        deletedAt: null,
        label: '',
      }),
    ).toBe(false);
  });

  it('tombstones: a remote delete removes the local session, a local delete wipes the cloud copy', async () => {
    const server = new FakeServer();
    const a = track_(makeEngine(await freshDb(), server));
    a.engine.start();
    await recordSession(a, 's1');
    await recordSession(a, 's2');
    await flush(a.engine);
    await a.engine.syncNow();

    const b = track_(makeEngine(await freshDb(), server));
    await b.engine.syncNow();
    expect(await b.repos.sessions.get('s1')).not.toBeNull();

    // phone A deletes s1 → tombstone without content on the server
    await a.repos.sessions.remove('s1');
    await flush(a.engine);
    await a.engine.syncNow();
    const dead = server.get('session', 's1')!;
    expect(dead.deletedAt).not.toBeNull();
    expect(dead.payload).toEqual({});

    // phone B pulls: s1 and its fixes are gone, s2 stays
    await b.engine.syncNow();
    expect(await b.repos.sessions.get('s1')).toBeNull();
    expect(await b.repos.sessions.getFixes('s1')).toEqual([]);
    expect(await b.repos.sessions.get('s2')).not.toBeNull();
  });

  it('import of local sessions is resumable after a network failure', async () => {
    const db = await freshDb();
    const server = new FakeServer();
    const h = track_(makeEngine(db, server));
    // recorded before the account existed: not started → nothing queued
    await h.repos.tracks.upsert(track('t1'));
    await h.repos.karts.upsert({ id: 'k1', name: 'Rotax', createdAt: 1 });
    for (const id of ['s1', 's2', 's3']) await recordSession(h, id);
    expect(await h.engine.localOnlyCount()).toEqual({ sessions: 3, tracks: 1 });

    server.failAfter = 3; // profile skipped (never edited): t1, k1, s1 pass, s2 fails
    const seen: number[] = [];
    await expect(h.engine.importLocal((p) => seen.push(p.done))).rejects.toMatchObject({
      kind: 'network',
    });
    expect(await h.engine.localOnlyCount()).toEqual({ sessions: 2, tracks: 0 });

    server.failAfter = null;
    const progress: { done: number; total: number; label?: string }[] = [];
    const r = await h.engine.importLocal((p) =>
      progress.push({ done: p.done, total: p.total, label: p.current?.label }),
    );
    expect(r).toEqual({ sessions: 2, tracks: 0 });
    expect(progress.at(-1)).toMatchObject({ done: 3, total: 3 });
    expect(await h.engine.localOnlyCount()).toEqual({ sessions: 0, tracks: 0 });
    // every item uploaded exactly once
    const ids = server.pushes.map((p) => `${p.entity}:${p.id}`);
    expect(ids.sort()).toEqual(['kart:k1', 'session:s1', 'session:s2', 'session:s3', 'track:t1']);
  });

  it('never syncs during a Live session', async () => {
    const server = new FakeServer();
    const h = track_(makeEngine(await freshDb(), server));
    h.engine.start();
    h.host.live = true;
    await recordSession(h, 's1');
    await flush(h.engine);
    const push = jest.spyOn(server, 'push');
    const pull = jest.spyOn(server, 'pull');
    await h.engine.syncNow();
    expect(push).not.toHaveBeenCalled();
    expect(pull).not.toHaveBeenCalled();
    expect(h.engine.getStatus().pending).toBe(1);

    h.host.live = false;
    await h.engine.syncNow();
    expect(push).toHaveBeenCalled();
    expect(h.engine.getStatus().pending).toBe(0);
  });

  it('profile: pushed when edited, newer remote profile applied', async () => {
    const server = new FakeServer();
    const h = track_(makeEngine(await freshDb(), server));
    h.host.profile = {
      profile: {
        firstName: 'Léa',
        level: 'regular',
        kartType: 'rental',
        category: '',
        updatedAt: 50,
      },
      units: 'kmh',
    };
    h.engine.markDirty('profile', PROFILE_ID, 'upsert');
    await flush(h.engine);
    await h.engine.syncNow();
    expect(server.get('profile', PROFILE_ID)?.payload).toMatchObject({
      firstName: 'Léa',
      units: 'kmh',
    });

    server.remoteWrite({
      entity: 'profile',
      id: PROFILE_ID,
      payload: {
        firstName: 'Léa',
        level: 'advanced',
        kartType: 'twoStroke',
        category: 'X30',
        units: 'mph',
      },
      updatedAt: 90,
      deletedAt: null,
    });
    await h.engine.syncNow();
    expect(h.host.applied.at(-1)).toEqual({
      profile: {
        firstName: 'Léa',
        level: 'advanced',
        kartType: 'twoStroke',
        category: 'X30',
        updatedAt: 90,
      },
      units: 'mph',
    });
  });

  it('signed out: disabled, nothing sent; another account resets the local sync state', async () => {
    const db = await freshDb();
    const server = new FakeServer();
    const h = track_(makeEngine(db, server));
    h.auth.state = { status: 'signedOut' };
    h.engine.start();
    await recordSession(h, 's1');
    await flush(h.engine);
    await h.engine.syncNow();
    expect(h.engine.getStatus().state).toBe('disabled');
    expect(server.pushes).toHaveLength(0);

    h.auth.set(signedIn('u1'));
    await h.engine.syncNow();
    expect(server.get('session', 's1')).toBeDefined();
    expect(await h.engine.localOnlyCount()).toEqual({ sessions: 0, tracks: 0 });

    // user B signs in on the same phone: markers reset, the import is offered again
    const other = track_(makeEngine(db, new FakeServer(), 'u2'));
    await other.engine.syncNow();
    expect(await other.engine.localOnlyCount()).toEqual({ sessions: 1, tracks: 0 });
  });

  it('server errors are retried then reported; export writes a JSON file', async () => {
    const server = new FakeServer();
    const h = track_(makeEngine(await freshDb(), server));
    h.engine.start();
    await recordSession(h, 's1');
    await flush(h.engine);
    jest.spyOn(server, 'pull').mockRejectedValueOnce(new SyncError('server', 'boom'));
    await h.engine.syncNow();
    expect(h.engine.getStatus()).toMatchObject({ state: 'error', error: 'sync:errors.server' });
    await h.engine.syncNow();
    expect(h.engine.getStatus().state).toBe('idle');

    const uri = await h.engine.exportMyData();
    expect(uri).toMatch(/^file:\/\/\/cache\/chrono-karting-account-\d{4}-\d{2}-\d{2}\.json#\d+$/);

    await h.engine.resetLocalState();
    expect(h.engine.getStatus()).toEqual({ state: 'disabled', lastSyncedAt: null, pending: 0 });
    expect(await h.engine.localOnlyCount()).toEqual({ sessions: 1, tracks: 0 });
  });
});

// ---------------------------------------------------------------- qa (vague 2) complements
describe('sync engine — qa', () => {
  it('a Live session starting during a sync stops the uploads at once and skips the pull', async () => {
    const server = new FakeServer();
    const h = track_(makeEngine(await freshDb(), server));
    h.host.live = true; // keep the start-up sync from sending anything yet
    h.engine.start();
    for (const id of ['s1', 's2', 's3']) await recordSession(h, id);
    await flush(h.engine);
    h.host.live = false;
    const realPush = server.push.bind(server);
    const push = jest.spyOn(server, 'push').mockImplementation(async (r) => {
      const ok = await realPush(r);
      h.host.live = true; // the pilot pressed Start while the first item was uploading
      return ok;
    });
    const pull = jest.spyOn(server, 'pull');
    await h.engine.syncNow();
    expect(push).toHaveBeenCalledTimes(1);
    expect(pull).not.toHaveBeenCalled();
    expect(h.engine.getStatus().pending).toBe(2);
    // Live over: the rest goes
    push.mockImplementation(realPush);
    h.host.live = false;
    await h.engine.syncNow();
    expect(h.engine.getStatus()).toMatchObject({ state: 'idle', pending: 0 });
  });

  it('concurrent syncNow calls are coalesced (one at a time, one more round at most)', async () => {
    const server = new FakeServer();
    const h = track_(makeEngine(await freshDb(), server));
    await h.repos.tracks.upsert(track('t1'));
    const pull = jest.spyOn(server, 'pull');
    await Promise.all([h.engine.syncNow(), h.engine.syncNow(), h.engine.syncNow()]);
    // 4 entities pulled per round: first round + one coalesced round
    expect(pull.mock.calls.length).toBeLessThanOrEqual(8);
    expect(pull.mock.calls.length % 4).toBe(0);
  });

  it('offline: queue kept and reported, then flushed when the network is back', async () => {
    const server = new FakeServer();
    const h = track_(makeEngine(await freshDb(), server));
    h.engine.start();
    server.offline = true;
    await recordSession(h, 's1');
    await h.repos.tracks.upsert(track('t9'));
    await flush(h.engine);
    await h.engine.syncNow();
    expect(h.engine.getStatus()).toMatchObject({ state: 'offline', pending: 2 });
    expect(server.rows.size).toBe(0);
    server.offline = false;
    await h.engine.syncNow();
    expect(h.engine.getStatus()).toMatchObject({ state: 'idle', pending: 0 });
    expect(server.get('session', 's1')).toBeDefined();
    expect(server.get('track', 't9')).toBeDefined();
  });

  it('LWW: a local deletion newer than a remote edit wins on both sides', async () => {
    const server = new FakeServer();
    const h = track_(makeEngine(await freshDb(), server));
    h.engine.start();
    await recordSession(h, 's1');
    await flush(h.engine);
    await h.engine.syncNow();
    // another phone renamed it long ago (old clock), we delete it now
    server.remoteWrite({
      entity: 'session',
      id: 's1',
      payload: { summary: { ...summary('s1'), name: 'old rename' } },
      updatedAt: 50,
      deletedAt: null,
    });
    await h.repos.sessions.remove('s1');
    await flush(h.engine);
    await h.engine.syncNow();
    expect(server.get('session', 's1')?.deletedAt).not.toBeNull();
    expect(await h.repos.sessions.get('s1')).toBeNull();
  });

  it('LWW: a remote edit newer than the local copy replaces it, an older one does not', async () => {
    const server = new FakeServer();
    const h = track_(makeEngine(await freshDb(), server));
    await h.repos.karts.upsert({ id: 'k1', name: 'Local', createdAt: 1 });
    await h.engine.syncNow(); // not started: nothing queued; pull only
    const localAt = Date.now();
    server.remoteWrite({
      entity: 'kart',
      id: 'k1',
      payload: { id: 'k1', name: 'Older', createdAt: 1 },
      updatedAt: 1,
      deletedAt: null,
    });
    await h.engine.syncNow();
    expect((await h.repos.karts.list()).find((k) => k.id === 'k1')?.name).toBe('Local');
    server.remoteWrite({
      entity: 'kart',
      id: 'k1',
      payload: { id: 'k1', name: 'Newer', createdAt: 1 },
      updatedAt: localAt + 60_000,
      deletedAt: null,
    });
    await h.engine.syncNow();
    expect((await h.repos.karts.list()).find((k) => k.id === 'k1')?.name).toBe('Newer');
  });

  // BUGS.md (qa, vague 2): an item the server refuses MAX_ATTEMPTS (5) times stays in the outbox
  // for ever, never retried, while the status says "idle" with 1 pending: the user is never told.
  it.failing(
    'an item refused 5 times by the server is reported, not left pending silently',
    async () => {
      const server = new FakeServer();
      const h = track_(makeEngine(await freshDb(), server));
      h.host.live = true;
      h.engine.start();
      await h.repos.tracks.upsert(track('bad'));
      await flush(h.engine);
      h.host.live = false;
      const realPush = server.push.bind(server);
      jest.spyOn(server, 'push').mockImplementation(async (r) => {
        if (r.id === 'bad') throw new SyncError('server', 'value too long');
        return realPush(r);
      });
      for (let i = 0; i < 6; i++) await h.engine.syncNow();
      const st = h.engine.getStatus();
      // what happens today: { state: 'idle', pending: 1 } for ever
      expect(st.state === 'error' || st.pending === 0).toBe(true);
    },
  );
});
