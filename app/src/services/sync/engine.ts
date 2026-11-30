/**
 * Offline-first sync engine (implements the `SyncService` contract). Transport-agnostic: the
 * Supabase transport lives in `backend.ts`; tests use an in-memory backend with the same
 * last-writer-wins rule as `sync_upsert`. See README.md for the conflict rules.
 */
import type { SqlDb } from '@/data/sql';
import type {
  AuthService,
  PilotProfile,
  SyncEntity,
  SyncService,
  SyncStatus,
  Unsubscribe,
} from '@/services/contracts';

import {
  ackOutbox,
  applyRemote,
  buildPush,
  countOutbox,
  enqueue,
  failOutbox,
  getMeta,
  importCandidates,
  listOutbox,
  localOnlyCount,
  markUploaded,
  PROFILE_ID,
  remoteWins,
  resetSyncState,
  setMeta,
  unmarkUploaded,
  type OutboxItem,
  type PushRecord,
  type RemoteRow,
  type SessionPayload,
  type SyncOp,
} from './local';

export interface Cursor {
  at: string;
  id: string;
}

export type SyncErrorKind = 'network' | 'auth' | 'server';

export class SyncError extends Error {
  constructor(
    public readonly kind: SyncErrorKind,
    message?: string,
  ) {
    super(message ?? kind);
    this.name = 'SyncError';
  }
}

/** Network side. Every method throws `SyncError` on failure. */
export interface SyncBackend {
  /** `sync_upsert`: true when the server kept this version (newer than what it had). */
  push(r: PushRecord): Promise<boolean>;
  /** Rows changed after `cursor` (server clock), ordered by (server_updated_at, id). */
  pull(entity: SyncEntity, cursor: Cursor | null, limit: number): Promise<RemoteRow[]>;
  sessionDetail(id: string): Promise<Pick<SessionPayload, 'laps' | 'fixesGz' | 'imuGz'>>;
  /** Everything the account holds (export my data). */
  exportAll(): Promise<Record<string, unknown>>;
}

export interface ProfileSnapshot {
  profile: PilotProfile;
  units: 'kmh' | 'mph';
}

/** What the engine needs from the rest of the app (wired in `index.ts`, mocked in tests). */
export interface SyncHost {
  /** a Live session is running: never sync then (CPU, radio and battery go to timing) */
  isLiveActive(): boolean;
  getProfile(): ProfileSnapshot | null;
  applyProfile(p: ProfileSnapshot): Promise<void>;
  /** `(listener) => unsubscribe`, listener gets 'active' | 'background' | … */
  onAppState(cb: (state: string) => void): Unsubscribe;
  /** `(listener) => unsubscribe`: called when the local profile changed */
  onProfileChange(cb: () => void): Unsubscribe;
  /** writes a cache file, returns its URI */
  writeFile(name: string, content: string): Promise<string>;
  /** register the repos' write listener (`setDirtyListener`) */
  setDirtyListener(l: ((e: SyncEntity, id: string, op: SyncOp) => void) | null): void;
}

export interface SyncEngineDeps {
  getDb: () => Promise<SqlDb>;
  backend: SyncBackend;
  auth: Pick<AuthService, 'getState' | 'onChange'>;
  host: SyncHost;
  now?: () => number;
  /** foreground periodic sync (default 5 min) */
  intervalMs?: number;
  /** delay between a local write and its upload (default 5 s) */
  debounceMs?: number;
  /** retry delay while a Live session runs (default 60 s) */
  liveRetryMs?: number;
}

const PAGE = 200;
const MAX_ATTEMPTS = 5;
const PULL_ORDER: SyncEntity[] = ['profile', 'track', 'kart', 'session'];

export interface SupabaseSyncService extends SyncService {
  /** Wipes the local queue / markers / cursors (account deleted). */
  resetLocalState(): Promise<void>;
}

export function createSyncEngine(deps: SyncEngineDeps): SupabaseSyncService {
  const now = deps.now ?? Date.now;
  const intervalMs = deps.intervalMs ?? 5 * 60_000;
  const debounceMs = deps.debounceMs ?? 5_000;
  const liveRetryMs = deps.liveRetryMs ?? 60_000;
  const { backend, host, auth } = deps;

  let status: SyncStatus = { state: 'disabled', lastSyncedAt: null, pending: 0 };
  const listeners = new Set<(s: SyncStatus) => void>();
  let running: Promise<void> | null = null;
  let again = false;
  let started = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let interval: ReturnType<typeof setInterval> | null = null;
  let appActive = true;
  const subs: Unsubscribe[] = [];
  /** writes waiting for the DB (markDirty never blocks) */
  let writes: Promise<void> = Promise.resolve();

  const signedInUser = (): string | null => {
    const s = auth.getState();
    return s.status === 'signedIn' ? s.user.id : null;
  };

  function setStatus(patch: Partial<SyncStatus>) {
    const next: SyncStatus = { ...status, ...patch };
    if (next.state !== 'error') delete next.error;
    if (
      next.state === status.state &&
      next.lastSyncedAt === status.lastSyncedAt &&
      next.pending === status.pending &&
      next.error === status.error
    ) {
      return;
    }
    status = next;
    for (const l of listeners) l(status);
  }

  async function refreshPending() {
    const db = await deps.getDb();
    setStatus({ pending: await countOutbox(db) });
  }

  function schedule(delay: number) {
    if (!started || !signedInUser()) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void engine.syncNow();
    }, delay);
  }

  /** Same account as the local sync state? Otherwise start over (another account signed in). */
  async function ensureOwner(db: SqlDb, uid: string) {
    const owner = await getMeta(db, 'owner');
    if (owner !== uid) {
      if (owner != null) await resetSyncState(db);
      await setMeta(db, 'owner', uid);
    }
  }

  async function profileRecord(): Promise<PushRecord | null> {
    const p = host.getProfile();
    if (!p) return null;
    return {
      entity: 'profile',
      id: PROFILE_ID,
      payload: { ...p.profile, units: p.units },
      updatedAt: p.profile.updatedAt,
      deletedAt: null,
      label: p.profile.firstName,
    };
  }

  async function recordFor(db: SqlDb, item: OutboxItem): Promise<PushRecord | null> {
    if (item.entity === 'profile') return profileRecord();
    return buildPush(db, item.entity, item.id, item.op, item.queuedAt);
  }

  async function sendOne(db: SqlDb, rec: PushRecord) {
    await backend.push(rec);
    if (rec.deletedAt != null) await unmarkUploaded(db, rec.entity, rec.id);
    else await markUploaded(db, rec.entity, rec.id, now(), rec.fixes);
  }

  async function pushQueue(db: SqlDb) {
    for (;;) {
      const items = (await listOutbox(db, PAGE)).filter((i) => i.attempts < MAX_ATTEMPTS);
      if (items.length === 0) return;
      let progressed = false;
      for (const item of items) {
        if (host.isLiveActive()) return;
        try {
          const rec = await recordFor(db, item);
          if (rec) await sendOne(db, rec);
          await ackOutbox(db, item);
          progressed = true;
        } catch (e) {
          if (e instanceof SyncError && e.kind !== 'server') throw e;
          await failOutbox(db, item);
        }
      }
      setStatus({ pending: await countOutbox(db) });
      if (!progressed) return;
    }
  }

  async function pullEntity(db: SqlDb, entity: SyncEntity) {
    const key = `cursor.${entity}`;
    const raw = await getMeta(db, key);
    let cursor: Cursor | null = raw ? (JSON.parse(raw) as Cursor) : null;
    for (;;) {
      if (host.isLiveActive()) return;
      const rows = await backend.pull(entity, cursor, PAGE);
      for (const row of rows) {
        if (row.entity === 'profile') {
          const local = host.getProfile();
          const remote = row.data as PilotProfile & { units?: 'kmh' | 'mph' };
          if (!local || row.updatedAt > local.profile.updatedAt) {
            const { units, ...profile } = remote;
            await host.applyProfile({
              profile: { ...profile, updatedAt: row.updatedAt },
              units: units ?? local?.units ?? 'kmh',
            });
          }
        } else if (await remoteWins(db, row)) {
          const detail =
            row.entity === 'session' && row.deletedAt == null
              ? await backend.sessionDetail(row.id)
              : null;
          await applyRemote(db, row, detail, now());
        }
        cursor = { at: row.serverUpdatedAt, id: row.id };
      }
      if (cursor) await setMeta(db, key, JSON.stringify(cursor));
      if (rows.length < PAGE) return;
    }
  }

  async function run() {
    const uid = signedInUser();
    if (!uid) {
      setStatus({ state: 'disabled' });
      return;
    }
    const db = await deps.getDb();
    await writes;
    if (host.isLiveActive()) {
      await refreshPending();
      schedule(liveRetryMs);
      return;
    }
    setStatus({ state: 'syncing' });
    try {
      await ensureOwner(db, uid);
      await pushQueue(db);
      for (const e of PULL_ORDER) await pullEntity(db, e);
      if (host.isLiveActive()) {
        setStatus({ state: 'idle', pending: await countOutbox(db) });
        schedule(liveRetryMs);
        return;
      }
      const at = now();
      await setMeta(db, 'lastSyncedAt', String(at));
      setStatus({ state: 'idle', lastSyncedAt: at, pending: await countOutbox(db) });
    } catch (e) {
      const kind = e instanceof SyncError ? e.kind : 'server';
      const pending = await countOutbox(db).catch(() => status.pending);
      if (kind === 'network') setStatus({ state: 'offline', pending });
      else setStatus({ state: 'error', error: `sync:errors.${kind}`, pending });
    }
  }

  const engine: SupabaseSyncService = {
    getStatus: () => status,
    onStatus(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    markDirty(entity, id, op) {
      const at = now();
      writes = writes
        .then(async () => {
          const db = await deps.getDb();
          await enqueue(db, entity, id, op, at);
          await refreshPending();
        })
        .catch(() => {});
      schedule(debounceMs);
    },
    syncNow() {
      if (running) {
        again = true;
        return running;
      }
      running = (async () => {
        try {
          do {
            again = false;
            await run();
          } while (again);
        } finally {
          running = null;
        }
      })();
      return running;
    },
    async localOnlyCount() {
      return localOnlyCount(await deps.getDb());
    },
    async importLocal(onProgress) {
      const uid = signedInUser();
      if (!uid) throw new SyncError('auth');
      const db = await deps.getDb();
      await writes;
      await ensureOwner(db, uid);
      // resumable: candidates exclude what is already uploaded (markers survive a restart)
      const items = await importCandidates(db);
      const total = items.length + 1;
      let done = 0;
      const counts = { sessions: 0, tracks: 0 };
      onProgress({ done, total });
      const profile = await profileRecord();
      if (profile && profile.updatedAt > 0) await sendOne(db, profile);
      onProgress({ done: ++done, total });
      for (const it of items) {
        onProgress({ done, total, current: { entity: it.entity, label: it.label } });
        const rec = await buildPush(
          db,
          it.entity as Exclude<SyncEntity, 'profile'>,
          it.id,
          'upsert',
          now(),
        );
        if (rec) await sendOne(db, rec);
        else await markUploaded(db, it.entity, it.id, now());
        if (it.entity === 'session') counts.sessions++;
        if (it.entity === 'track') counts.tracks++;
        onProgress({ done: ++done, total, current: { entity: it.entity, label: it.label } });
      }
      void engine.syncNow();
      return counts;
    },
    async exportMyData() {
      const data = await backend.exportAll();
      const at = new Date(now());
      const stamp = at.toISOString().slice(0, 10);
      const body = JSON.stringify(
        { format: 'chrono-karting-account', version: 1, exportedAt: at.toISOString(), ...data },
        null,
        2,
      );
      return host.writeFile(`chrono-karting-account-${stamp}.json`, body);
    },
    start() {
      if (started) return;
      started = true;
      host.setDirtyListener((e, id, op) => engine.markDirty(e, id, op));
      subs.push(
        auth.onChange((s) => {
          if (s.status === 'signedIn') void engine.syncNow();
          else if (s.status !== 'loading') setStatus({ state: 'disabled' });
        }),
        host.onAppState((s) => {
          appActive = s === 'active';
          if (appActive) void engine.syncNow();
        }),
        host.onProfileChange(() => engine.markDirty('profile', PROFILE_ID, 'upsert')),
      );
      interval = setInterval(() => {
        if (appActive) void engine.syncNow();
      }, intervalMs);
      void (async () => {
        const db = await deps.getDb();
        const last = await getMeta(db, 'lastSyncedAt');
        setStatus({
          lastSyncedAt: last ? Number(last) : null,
          pending: await countOutbox(db),
          state: signedInUser() ? 'idle' : 'disabled',
        });
        if (signedInUser()) void engine.syncNow();
      })().catch(() => {});
    },
    stop() {
      if (!started) return;
      started = false;
      host.setDirtyListener(null);
      for (const u of subs.splice(0)) u();
      if (timer) clearTimeout(timer);
      if (interval) clearInterval(interval);
      timer = null;
      interval = null;
    },
    async resetLocalState() {
      const db = await deps.getDb();
      await writes;
      await resetSyncState(db);
      setStatus({ state: 'disabled', lastSyncedAt: null, pending: 0 });
    },
  };
  return engine;
}
