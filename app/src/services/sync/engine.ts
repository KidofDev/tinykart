/**
 * Offline-first sync engine (implements the `SyncService` contract). Transport-agnostic: the
 * Supabase transport lives in `backend.ts`; tests use an in-memory backend with the same
 * last-writer-wins rule as `sync_push`. See README.md for the conflict rules.
 *
 * Order of a round: push the queue (batches of 100) → pull every entity (one call per page) →
 * move GPS traces through Storage (upload / download, resumable, optional Wi-Fi only).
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
  attachedFixCount,
  buildPush,
  countOutbox,
  dismissFailures,
  countTraceJobs,
  dropTraceJob,
  enqueue,
  failOutbox,
  failTraceJob,
  getMeta,
  importCandidates,
  listFailures,
  listOutbox,
  listTraceJobs,
  loadTrace,
  localFixCount,
  localOnlyCount,
  MAX_ATTEMPTS,
  markUploaded,
  PROFILE_ID,
  queueTrace,
  remoteWins,
  replaceTrace,
  resetSyncState,
  retryFailures,
  sessionExists,
  setMeta,
  unmarkUploaded,
  type OutboxItem,
  type PushRecord,
  type RemoteRow,
  type RemoteTrace,
  type SyncOp,
} from './local';
import { getTraceCodec, type TraceCodec } from './traces';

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

/** Per-element answer of `sync_push`. `stale` = the server already holds this version or a newer one. */
export interface PushResult {
  status: 'applied' | 'stale' | 'rejected';
  /** invalid | clock_skew | quota_exceeded | too_large | unknown_entity */
  error?: string;
}

export type Cursors = Partial<Record<string, Cursor | null>>;

export interface PullPage {
  changes: RemoteRow[];
  cursors: Cursors;
  hasMore: boolean;
  /** a cursor is older than the tombstone purge horizon (30 days): start over */
  resetRequired: boolean;
}

/** Network side. Every method throws `SyncError` on failure. */
export interface SyncBackend {
  /** `sync_push`: ≤ 100 changes, one result per element, same order. */
  pushBatch(recs: PushRecord[]): Promise<PushResult[]>;
  /** `sync_pull`: changes after the cursors (server clock), every entity in one call. */
  pull(cursors: Cursors, limit: number): Promise<PullPage>;
  /** puts `<uid>/<session>.ckt` in the `traces` bucket (overwrites) */
  uploadTrace(sessionId: string, bytes: Uint8Array): Promise<void>;
  /** `attach_trace` (checks the object exists and its size) */
  attachTrace(a: {
    sessionId: string;
    sha256: string;
    bytes: number;
    fixCount: number;
    imuCount: number;
  }): Promise<void>;
  downloadTrace(path: string): Promise<Uint8Array>;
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
  /** false on a metered (cellular) connection; absent = unknown, treated as unmetered */
  isUnmetered?(): Promise<boolean>;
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
  /** CKT1 codec; default: the one registered with `setTraceCodec` (none = traces stay queued) */
  getTraceCodec?: () => TraceCodec | null;
}

const PAGE = 200;
const BATCH = 100;
/** a batch stays well under the 1 MB `sync_push` limit */
const BATCH_BYTES = 700_000;
const PULL_LIMIT = 500;
/** errors that no retry can fix: the element is dropped from the queue */
const FATAL = new Set(['invalid', 'unknown_entity']);

export interface SupabaseSyncService extends SyncService {
  /** Wipes the local queue / markers / cursors (account deleted). */
  resetLocalState(): Promise<void>;
  /** Failed items get a fresh set of attempts, then a sync runs. */
  retryFailed(): Promise<void>;
  /** Forgets the failed items (local data kept). */
  dismissFailed(): Promise<void>;
  /** "Wi-Fi only" for the GPS traces (default off). */
  setWifiOnly(on: boolean): Promise<void>;
  getWifiOnly(): Promise<boolean>;
}

export function createSyncEngine(deps: SyncEngineDeps): SupabaseSyncService {
  const now = deps.now ?? Date.now;
  const intervalMs = deps.intervalMs ?? 5 * 60_000;
  const debounceMs = deps.debounceMs ?? 5_000;
  const liveRetryMs = deps.liveRetryMs ?? 60_000;
  const { backend, host, auth } = deps;
  const codec = (): TraceCodec | null => (deps.getTraceCodec ?? getTraceCodec)();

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
      next.error === status.error &&
      JSON.stringify(next.failures ?? []) === JSON.stringify(status.failures ?? [])
    ) {
      return;
    }
    status = next;
    for (const l of listeners) l(status);
  }

  /** queued changes + traces waiting for Storage (only counted once a codec can send them) */
  async function countPending(db: SqlDb): Promise<number> {
    return (await countOutbox(db)) + (codec() ? await countTraceJobs(db) : 0);
  }

  /** Ends a round: out-of-retry items turn the status into a visible error. */
  async function settle(db: SqlDb, patch: Partial<SyncStatus>) {
    const failures = await listFailures(db);
    const pending = await countPending(db);
    if (failures.length > 0) {
      setStatus({ ...patch, state: 'error', error: 'sync:errors.rejected', failures, pending });
    } else {
      setStatus({ ...patch, failures: [], pending });
    }
  }

  async function refreshPending() {
    const db = await deps.getDb();
    setStatus({ pending: await countPending(db) });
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

  /** What a successful push implies locally (markers, trace to upload). */
  async function afterPush(db: SqlDb, rec: PushRecord) {
    if (rec.deletedAt != null) {
      await unmarkUploaded(db, rec.entity, rec.id);
      if (rec.entity === 'session') await dropTraceJob(db, rec.id);
      return;
    }
    await markUploaded(db, rec.entity, rec.id, now());
    if (rec.entity === 'session') {
      const n = await localFixCount(db, rec.id);
      if (n > 0 && (await attachedFixCount(db, rec.id)) !== n) {
        await queueTrace(
          db,
          {
            sessionId: rec.id,
            direction: 'up',
            path: null,
            sha256: null,
            bytes: 0,
            fixCount: n,
            imuCount: 0,
          },
          now(),
        );
      }
    }
  }

  /** One record, now (import). Throws when the server refuses it. */
  async function sendOne(db: SqlDb, rec: PushRecord) {
    const [res] = await backend.pushBatch([rec]);
    if (!res || res.status === 'rejected') throw new SyncError('server', res?.error ?? 'rejected');
    await afterPush(db, rec);
  }

  /** Sends a batch; a refused batch is retried element by element so one bad row blocks nobody. */
  async function sendBatch(db: SqlDb, batch: { item: OutboxItem; rec: PushRecord }[]) {
    let results: PushResult[];
    try {
      results = await backend.pushBatch(batch.map((b) => b.rec));
    } catch (e) {
      if (!(e instanceof SyncError) || e.kind !== 'server') throw e;
      if (batch.length > 1) {
        for (const one of batch) await sendBatch(db, [one]);
        return false;
      }
      await failOutbox(db, batch[0]!.item, e.message);
      return false;
    }
    let progressed = false;
    for (let i = 0; i < batch.length; i++) {
      const { item, rec } = batch[i]!;
      const res = results[i];
      if (res && res.status !== 'rejected') {
        await afterPush(db, rec);
        await ackOutbox(db, item);
        progressed = true;
      } else if (res?.error && FATAL.has(res.error)) {
        await failOutbox(db, item, res.error, true); // can never succeed: reported, not retried
      } else {
        // clock_skew, quota_exceeded, too_large, unreadable answer: 5 attempts, then reported
        await failOutbox(db, item, res?.error ?? 'invalid_response');
      }
    }
    return progressed;
  }

  async function pushQueue(db: SqlDb) {
    for (;;) {
      const items = (await listOutbox(db, PAGE)).filter((i) => i.attempts < MAX_ATTEMPTS);
      if (items.length === 0) return;
      let progressed = false;
      let batch: { item: OutboxItem; rec: PushRecord }[] = [];
      let bytes = 0;
      const flush = async () => {
        if (batch.length === 0) return;
        const b = batch;
        batch = [];
        bytes = 0;
        if (await sendBatch(db, b)) progressed = true;
      };
      for (const item of items) {
        if (host.isLiveActive()) return;
        let rec: PushRecord | null;
        try {
          rec = await recordFor(db, item);
        } catch (e) {
          await failOutbox(db, item, e instanceof Error ? e.message : String(e));
          continue;
        }
        if (!rec) {
          await ackOutbox(db, item); // nothing to send any more (row gone, built-in track)
          progressed = true;
          continue;
        }
        const size = JSON.stringify(rec.payload).length;
        if (batch.length >= BATCH || (batch.length > 0 && bytes + size > BATCH_BYTES))
          await flush();
        batch.push({ item, rec });
        bytes += size;
      }
      await flush();
      setStatus({ pending: await countPending(db) });
      if (!progressed) return;
    }
  }

  async function readCursors(db: SqlDb): Promise<Cursors> {
    const raw = await getMeta(db, 'cursors');
    return raw ? (JSON.parse(raw) as Cursors) : {};
  }

  /** A pulled session carries a trace this phone does not hold yet: queue its download. */
  async function considerTraceDown(db: SqlDb, row: RemoteRow) {
    const trace = (row.data as { trace?: RemoteTrace | null }).trace;
    if (!trace || trace.format !== 'ckt1') return;
    if (!(await sessionExists(db, row.id))) return;
    if ((await localFixCount(db, row.id)) > 0) return;
    await queueTrace(
      db,
      {
        sessionId: row.id,
        direction: 'down',
        path: trace.path,
        sha256: trace.sha256,
        bytes: trace.bytes,
        fixCount: trace.fixCount,
        imuCount: trace.imuCount,
      },
      now(),
    );
  }

  async function applyChange(db: SqlDb, row: RemoteRow) {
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
      return;
    }
    if (await remoteWins(db, row)) await applyRemote(db, row, now());
    // the trace changes on the server without a new client version (attach_trace): look at it
    // even when the row itself is not newer than ours
    if (row.entity === 'session' && row.deletedAt == null) await considerTraceDown(db, row);
  }

  async function pullAll(db: SqlDb) {
    let reset = false;
    for (;;) {
      if (host.isLiveActive()) return;
      const cursors = await readCursors(db);
      const page = await backend.pull(cursors, PULL_LIMIT);
      if (page.resetRequired) {
        if (reset) throw new SyncError('server', 'reset_required twice');
        reset = true;
        await setMeta(db, 'cursors', null);
        continue;
      }
      for (const row of page.changes) {
        if (host.isLiveActive()) return;
        await applyChange(db, row);
      }
      await setMeta(db, 'cursors', JSON.stringify({ ...cursors, ...page.cursors }));
      if (!page.hasMore) return;
    }
  }

  async function wifiBlocked(): Promise<boolean> {
    const db = await deps.getDb();
    if ((await getMeta(db, 'wifiOnly')) !== '1') return false;
    return host.isUnmetered ? !(await host.isUnmetered()) : false;
  }

  async function processTraces(db: SqlDb) {
    const c = codec();
    if (!c || (await wifiBlocked())) return;
    for (const job of await listTraceJobs(db)) {
      if (job.attempts >= MAX_ATTEMPTS) continue;
      if (host.isLiveActive()) return;
      try {
        if (!(await sessionExists(db, job.sessionId))) {
          await dropTraceJob(db, job.sessionId);
          continue;
        }
        if (job.direction === 'up') {
          const t = await loadTrace(db, job.sessionId);
          if (t.fixes.length === 0) {
            await dropTraceJob(db, job.sessionId);
            continue;
          }
          const enc = await c.encode(t);
          await backend.uploadTrace(job.sessionId, enc.bytes);
          await backend.attachTrace({
            sessionId: job.sessionId,
            sha256: enc.sha256,
            bytes: enc.bytes.length,
            fixCount: t.fixes.length,
            imuCount: t.imu.length,
          });
          await markUploaded(db, 'session', job.sessionId, now(), t.fixes.length);
        } else {
          const bytes = await backend.downloadTrace(job.path ?? '');
          if (job.sha256 && (await c.sha256(bytes)) !== job.sha256) {
            throw new SyncError('server', 'trace checksum mismatch');
          }
          const t = await c.decode(bytes);
          if ((await localFixCount(db, job.sessionId)) === 0) {
            await replaceTrace(db, job.sessionId, t.fixes, t.imu, now());
          }
        }
        await dropTraceJob(db, job.sessionId);
      } catch (e) {
        if (e instanceof SyncError && e.kind !== 'server') throw e;
        await failTraceJob(db, job.sessionId); // bad file, refused attach: retry later, 5 times
      }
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
      await pullAll(db);
      await processTraces(db);
      if (host.isLiveActive()) {
        await settle(db, { state: 'idle' });
        schedule(liveRetryMs);
        return;
      }
      const at = now();
      await setMeta(db, 'lastSyncedAt', String(at));
      await settle(db, { state: 'idle', lastSyncedAt: at });
    } catch (e) {
      const kind = e instanceof SyncError ? e.kind : 'server';
      const pending = await countPending(db).catch(() => status.pending);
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
          pending: await countPending(db),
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
    async retryFailed() {
      const db = await deps.getDb();
      await retryFailures(db);
      await settle(db, { state: 'idle' });
      await engine.syncNow();
    },
    async dismissFailed() {
      const db = await deps.getDb();
      await dismissFailures(db);
      await settle(db, { state: 'idle' });
    },
    async setWifiOnly(on) {
      await setMeta(await deps.getDb(), 'wifiOnly', on ? '1' : null);
    },
    async getWifiOnly() {
      return (await getMeta(await deps.getDb(), 'wifiOnly')) === '1';
    },
    async resetLocalState() {
      const db = await deps.getDb();
      await writes;
      await resetSyncState(db);
      setStatus({ state: 'disabled', lastSyncedAt: null, pending: 0, failures: undefined });
    },
  };
  return engine;
}
