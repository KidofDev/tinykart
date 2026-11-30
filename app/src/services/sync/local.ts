/**
 * Local side of the sync: offline queue (`sync_outbox`), upload markers (`sync_uploaded`),
 * metadata (`sync_meta`), payload building and last-writer-wins application of remote rows.
 *
 * Remote rows are written with plain SQL (never through the repos) so applying a pull does not
 * mark the rows dirty again.
 */
import type { GpsFix, ImuSample, Kart, Lap, SessionSummary, Track } from '@chrono/timing-core';

import type { SqlDb, SqlValue } from '@/data/sql';
import type { SyncEntity } from '@/services/contracts';

import { packJson, unpackJson } from './codec';

export type SyncOp = 'upsert' | 'delete';

export interface OutboxItem {
  entity: SyncEntity;
  id: string;
  op: SyncOp;
  queuedAt: number;
  attempts: number;
}

/** What goes to `sync_upsert(entity, row_id, payload, row_updated_at, row_deleted_at)`. */
export interface PushRecord {
  entity: SyncEntity;
  id: string;
  payload: Record<string, unknown>;
  updatedAt: number;
  deletedAt: number | null;
  /** sessions: number of fixes carried by `payload.fixesGz` (absent = not re-sent) */
  fixes?: number;
  /** label for the import animation */
  label: string;
}

/** Session payload stored in the cloud (`sessions` + `laps`). */
export interface SessionPayload {
  trackId: string | null;
  startedAt: number;
  /** SessionSummary (setup included) */
  summary: SessionSummary;
  laps: Lap[];
  fixesGz?: string;
  imuGz?: string;
}

/** One remote row, as pulled (session details fetched separately). */
export interface RemoteRow {
  entity: SyncEntity;
  id: string;
  updatedAt: number;
  deletedAt: number | null;
  serverUpdatedAt: string;
  /** track: Track · kart: Kart · session: { trackId, startedAt, summary } · profile: profile */
  data: unknown;
}

export const PROFILE_ID = 'me';

// ------------------------------------------------------------------ outbox
export async function enqueue(
  db: SqlDb,
  entity: SyncEntity,
  id: string,
  op: SyncOp,
  now: number,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO sync_outbox (entity, id, op, queued_at, attempts) VALUES (?, ?, ?, ?, 0)
     ON CONFLICT(entity, id) DO UPDATE SET op = excluded.op, queued_at = excluded.queued_at, attempts = 0`,
    [entity, id, op, now],
  );
}

export async function listOutbox(db: SqlDb, limit = 200): Promise<OutboxItem[]> {
  const rows = await db.getAllAsync<{
    entity: SyncEntity;
    id: string;
    op: SyncOp;
    queued_at: number;
    attempts: number;
  }>('SELECT * FROM sync_outbox ORDER BY queued_at LIMIT ?', [limit]);
  return rows.map((r) => ({
    entity: r.entity,
    id: r.id,
    op: r.op,
    queuedAt: r.queued_at,
    attempts: r.attempts,
  }));
}

/** Removes the item only if it was not re-queued meanwhile (a newer write keeps it queued). */
export async function ackOutbox(db: SqlDb, item: OutboxItem): Promise<void> {
  await db.runAsync('DELETE FROM sync_outbox WHERE entity = ? AND id = ? AND queued_at = ?', [
    item.entity,
    item.id,
    item.queuedAt,
  ]);
}

export async function failOutbox(db: SqlDb, item: OutboxItem): Promise<void> {
  await db.runAsync('UPDATE sync_outbox SET attempts = attempts + 1 WHERE entity = ? AND id = ?', [
    item.entity,
    item.id,
  ]);
}

export async function countOutbox(db: SqlDb): Promise<number> {
  const r = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM sync_outbox', []);
  return r?.n ?? 0;
}

export async function isQueued(db: SqlDb, entity: SyncEntity, id: string): Promise<boolean> {
  const r = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM sync_outbox WHERE entity = ? AND id = ?',
    [entity, id],
  );
  return (r?.n ?? 0) > 0;
}

// ------------------------------------------------------------------ meta
export async function getMeta(db: SqlDb, key: string): Promise<string | null> {
  const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM sync_meta WHERE key = ?', [
    key,
  ]);
  return r?.value ?? null;
}

export async function setMeta(db: SqlDb, key: string, value: string | null): Promise<void> {
  if (value == null) {
    await db.runAsync('DELETE FROM sync_meta WHERE key = ?', [key]);
    return;
  }
  await db.runAsync(
    'INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

/** Wipes queue, markers and cursors (account deleted, another account signed in). */
export async function resetSyncState(db: SqlDb): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.execAsync(
      'DELETE FROM sync_outbox; DELETE FROM sync_uploaded; DELETE FROM sync_meta;',
    );
  });
}

// ------------------------------------------------------------------ upload markers
export async function markUploaded(
  db: SqlDb,
  entity: SyncEntity,
  id: string,
  now: number,
  fixes?: number,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO sync_uploaded (entity, id, uploaded_at, fixes) VALUES (?, ?, ?, ?)
     ON CONFLICT(entity, id) DO UPDATE SET uploaded_at = excluded.uploaded_at,
       fixes = COALESCE(?, sync_uploaded.fixes)`,
    [entity, id, now, fixes ?? 0, fixes ?? null],
  );
}

export async function unmarkUploaded(db: SqlDb, entity: SyncEntity, id: string): Promise<void> {
  await db.runAsync('DELETE FROM sync_uploaded WHERE entity = ? AND id = ?', [entity, id]);
}

async function uploadedFixes(db: SqlDb, id: string): Promise<number | null> {
  const r = await db.getFirstAsync<{ fixes: number }>(
    "SELECT fixes FROM sync_uploaded WHERE entity = 'session' AND id = ?",
    [id],
  );
  return r ? r.fixes : null;
}

/** Local sessions / tracks the cloud has never received (offer the import after sign-up). */
export async function localOnlyCount(db: SqlDb): Promise<{ sessions: number; tracks: number }> {
  const s = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM sessions WHERE id NOT IN
       (SELECT id FROM sync_uploaded WHERE entity = 'session')`,
    [],
  );
  const t = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM tracks WHERE source != 'builtin' AND id NOT IN
       (SELECT id FROM sync_uploaded WHERE entity = 'track')`,
    [],
  );
  return { sessions: s?.n ?? 0, tracks: t?.n ?? 0 };
}

/** Everything the import must send, minus what is already uploaded (resumable). */
export async function importCandidates(
  db: SqlDb,
): Promise<{ entity: SyncEntity; id: string; label: string }[]> {
  const tracks = await db.getAllAsync<{ id: string; name: string }>(
    `SELECT id, name FROM tracks WHERE source != 'builtin' AND id NOT IN
       (SELECT id FROM sync_uploaded WHERE entity = 'track') ORDER BY created_at`,
    [],
  );
  const karts = await db.getAllAsync<{ id: string; name: string }>(
    `SELECT id, name FROM karts WHERE id NOT IN
       (SELECT id FROM sync_uploaded WHERE entity = 'kart') ORDER BY created_at`,
    [],
  );
  const sessions = await db.getAllAsync<{ id: string; name: string | null; track: string | null }>(
    `SELECT s.id, s.name, t.name AS track FROM sessions s LEFT JOIN tracks t ON t.id = s.track_id
     WHERE s.id NOT IN (SELECT id FROM sync_uploaded WHERE entity = 'session')
     ORDER BY s.started_at`,
    [],
  );
  return [
    ...tracks.map((r) => ({ entity: 'track' as const, id: r.id, label: r.name })),
    ...karts.map((r) => ({ entity: 'kart' as const, id: r.id, label: r.name })),
    ...sessions.map((r) => ({
      entity: 'session' as const,
      id: r.id,
      label: r.name ?? r.track ?? '',
    })),
  ];
}

// ------------------------------------------------------------------ rows → payloads
const parse = <T>(s: string | null | undefined, fallback: T): T => {
  if (s == null) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
};

interface TrackRow {
  id: string;
  name: string;
  country: string | null;
  city: string | null;
  start_json: string;
  direction: number;
  splits_json: string;
  outline_json: string | null;
  length_m: number | null;
  source: string;
  created_at: number;
  updated_at: number;
}

const rowToTrack = (r: TrackRow): Track => ({
  id: r.id,
  name: r.name,
  country: r.country,
  city: r.city,
  start: parse(r.start_json, { a: { lat: 0, lon: 0 }, b: { lat: 0, lon: 0 } }),
  direction: (r.direction === 1 ? 1 : r.direction === -1 ? -1 : 0) as -1 | 0 | 1,
  splits: parse(r.splits_json, []),
  outline: parse(r.outline_json, null),
  lengthM: r.length_m,
  source: r.source as Track['source'],
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

interface SessionRow {
  id: string;
  track_id: string | null;
  started_at: number;
  ended_at: number | null;
  source: string;
  lap_count: number;
  best_lap_ms: number | null;
  theoretical_best_ms: number | null;
  consistency: number | null;
  setup_json: string;
  name: string | null;
  updated_at: number;
}

interface LapRow {
  n: number;
  start_t: number;
  end_t: number;
  time_ms: number;
  distance_m: number;
  sector_json: string;
  max_speed: number;
  min_speed: number;
  valid: number;
  fix_start: number;
  fix_end: number;
}

/**
 * Builds the upload for one queued item. `null` = nothing to send (row gone without a delete,
 * built-in track). `includeFixes: 'auto'` sends the raw fixes only when their count changed
 * since the last upload (they are written once per session).
 */
export async function buildPush(
  db: SqlDb,
  entity: Exclude<SyncEntity, 'profile'>,
  id: string,
  op: SyncOp,
  now: number,
): Promise<PushRecord | null> {
  if (op === 'delete') {
    return { entity, id, payload: {}, updatedAt: now, deletedAt: now, label: '' };
  }
  if (entity === 'track') {
    const r = await db.getFirstAsync<TrackRow>('SELECT * FROM tracks WHERE id = ?', [id]);
    if (!r || r.source === 'builtin') return null;
    const t = rowToTrack(r);
    return {
      entity,
      id,
      payload: t as unknown as Record<string, unknown>,
      updatedAt: t.updatedAt,
      deletedAt: null,
      label: t.name,
    };
  }
  if (entity === 'kart') {
    const r = await db.getFirstAsync<{
      id: string;
      name: string;
      chassis: string | null;
      engine: string | null;
      notes: string | null;
      created_at: number;
      updated_at: number;
    }>('SELECT * FROM karts WHERE id = ?', [id]);
    if (!r) return null;
    const k: Kart = {
      id: r.id,
      name: r.name,
      chassis: r.chassis,
      engine: r.engine,
      notes: r.notes,
      createdAt: r.created_at,
    };
    return {
      entity,
      id,
      payload: k as unknown as Record<string, unknown>,
      updatedAt: r.updated_at,
      deletedAt: null,
      label: r.name,
    };
  }
  const r = await db.getFirstAsync<SessionRow>('SELECT * FROM sessions WHERE id = ?', [id]);
  if (!r) return null;
  const laps = await db.getAllAsync<LapRow>('SELECT * FROM laps WHERE session_id = ? ORDER BY n', [
    id,
  ]);
  const summary: SessionSummary = {
    id: r.id,
    trackId: r.track_id,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    source: r.source as SessionSummary['source'],
    lapCount: r.lap_count,
    bestLapMs: r.best_lap_ms,
    theoreticalBestMs: r.theoretical_best_ms,
    consistency: r.consistency,
    setup: parse(r.setup_json, {}),
    name: r.name,
  };
  const payload: SessionPayload = {
    trackId: r.track_id,
    startedAt: r.started_at,
    summary,
    laps: laps.map((l): Lap => ({
      n: l.n,
      startT: l.start_t,
      endT: l.end_t,
      timeMs: l.time_ms,
      distanceM: l.distance_m,
      sectorMs: parse(l.sector_json, []),
      maxSpeed: l.max_speed,
      minSpeed: l.min_speed,
      valid: l.valid === 1,
      fixRange: [l.fix_start, l.fix_end],
    })),
  };
  const count = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM fixes WHERE session_id = ?',
    [id],
  );
  const nFixes = count?.n ?? 0;
  let fixes: number | undefined;
  if (nFixes > 0 && (await uploadedFixes(db, id)) !== nFixes) {
    const rows = await db.getAllAsync<{
      t: number;
      lat: number;
      lon: number;
      speed: number | null;
      heading: number | null;
      hacc: number | null;
      alt: number | null;
      sats: number | null;
      fix_type: number | null;
      source: string;
    }>(
      'SELECT t, lat, lon, speed, heading, hacc, alt, sats, fix_type, source FROM fixes WHERE session_id = ? ORDER BY idx',
      [id],
    );
    // compact columnar form: far smaller once gzipped than an array of objects
    payload.fixesGz = packJson({
      v: 1,
      cols: ['t', 'lat', 'lon', 'speed', 'heading', 'hacc', 'alt', 'sats', 'fix_type', 'source'],
      rows: rows.map((f) => [
        f.t,
        f.lat,
        f.lon,
        f.speed,
        f.heading,
        f.hacc,
        f.alt,
        f.sats,
        f.fix_type,
        f.source,
      ]),
    });
    const imu = await db.getAllAsync<{
      t: number;
      ax: number;
      ay: number;
      az: number;
      gx: number | null;
      gy: number | null;
      gz: number | null;
    }>('SELECT t, ax, ay, az, gx, gy, gz FROM imu WHERE session_id = ? ORDER BY idx', [id]);
    if (imu.length) {
      payload.imuGz = packJson({
        v: 1,
        rows: imu.map((s) => [s.t, s.ax, s.ay, s.az, s.gx, s.gy, s.gz]),
      });
    }
    fixes = nFixes;
  }
  return {
    entity,
    id,
    payload: payload as unknown as Record<string, unknown>,
    updatedAt: r.updated_at,
    deletedAt: null,
    fixes,
    label: r.name ?? '',
  };
}

// ------------------------------------------------------------------ remote → local (LWW)
async function localUpdatedAt(
  db: SqlDb,
  entity: Exclude<SyncEntity, 'profile'>,
  id: string,
): Promise<number | null> {
  const table = entity === 'track' ? 'tracks' : entity === 'kart' ? 'karts' : 'sessions';
  const r = await db.getFirstAsync<{ u: number }>(
    `SELECT updated_at AS u FROM ${table} WHERE id = ?`,
    [id],
  );
  return r ? r.u : null;
}

/**
 * Last-writer-wins decision for one remote row: true when the remote version must replace the
 * local one. A local row still queued for upload wins ties (it will be pushed).
 */
export async function remoteWins(db: SqlDb, row: RemoteRow): Promise<boolean> {
  if (row.entity === 'profile') return false;
  const local = await localUpdatedAt(db, row.entity, row.id);
  const version = row.deletedAt ?? row.updatedAt;
  if (local == null) return row.deletedAt == null;
  if (version > local) return true;
  if (version < local) return false;
  return !(await isQueued(db, row.entity, row.id));
}

const CHUNK = 64;

async function insertFixes(db: SqlDb, sessionId: string, fixes: GpsFix[]): Promise<void> {
  for (let i = 0; i < fixes.length; i += CHUNK) {
    const chunk = fixes.slice(i, i + CHUNK);
    const params: SqlValue[] = [];
    chunk.forEach((f, k) => {
      params.push(
        sessionId,
        i + k,
        f.t,
        f.lat,
        f.lon,
        f.speed,
        f.heading,
        f.hAcc,
        f.alt ?? null,
        f.sats ?? null,
        f.fixType ?? null,
        f.source,
      );
    });
    await db.runAsync(
      `INSERT INTO fixes (session_id, idx, t, lat, lon, speed, heading, hacc, alt, sats, fix_type, source) VALUES ${chunk
        .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .join(', ')}`,
      params,
    );
  }
}

async function insertImu(db: SqlDb, sessionId: string, samples: ImuSample[]): Promise<void> {
  for (let i = 0; i < samples.length; i += CHUNK) {
    const chunk = samples.slice(i, i + CHUNK);
    const params: SqlValue[] = [];
    chunk.forEach((s, k) => {
      params.push(
        sessionId,
        i + k,
        s.t,
        s.ax,
        s.ay,
        s.az,
        s.gx ?? null,
        s.gy ?? null,
        s.gz ?? null,
      );
    });
    await db.runAsync(
      `INSERT INTO imu (session_id, idx, t, ax, ay, az, gx, gy, gz) VALUES ${chunk
        .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .join(', ')}`,
      params,
    );
  }
}

type FixTuple = [
  number,
  number,
  number,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
  string,
];

export function decodeFixes(packed: string): GpsFix[] {
  const data = unpackJson<{ rows: FixTuple[] }>(packed);
  return data.rows.map((r) => ({
    t: r[0],
    lat: r[1],
    lon: r[2],
    speed: r[3],
    heading: r[4],
    hAcc: r[5],
    alt: r[6],
    sats: r[7],
    fixType: r[8],
    source: r[9] as GpsFix['source'],
  }));
}

export function decodeImu(packed: string): ImuSample[] {
  const data = unpackJson<{ rows: (number | null)[][] }>(packed);
  return data.rows.map((r) => {
    const s: ImuSample = { t: r[0]!, ax: r[1]!, ay: r[2]!, az: r[3]! };
    if (r[4] != null) s.gx = r[4];
    if (r[5] != null) s.gy = r[5];
    if (r[6] != null) s.gz = r[6];
    return s;
  });
}

async function deleteLocal(db: SqlDb, entity: Exclude<SyncEntity, 'profile'>, id: string) {
  await db.withTransactionAsync(async () => {
    if (entity === 'session') {
      await db.runAsync('DELETE FROM fixes WHERE session_id = ?', [id]);
      await db.runAsync('DELETE FROM imu WHERE session_id = ?', [id]);
      await db.runAsync('DELETE FROM laps WHERE session_id = ?', [id]);
      await db.runAsync('DELETE FROM sessions WHERE id = ?', [id]);
    } else if (entity === 'track') {
      await db.runAsync('UPDATE sessions SET track_id = NULL WHERE track_id = ?', [id]);
      await db.runAsync('DELETE FROM tracks WHERE id = ?', [id]);
    } else {
      await db.runAsync('DELETE FROM karts WHERE id = ?', [id]);
    }
    await db.runAsync('DELETE FROM sync_outbox WHERE entity = ? AND id = ?', [entity, id]);
  });
}

/**
 * Writes one remote row locally (call after `remoteWins`). Sessions need their details
 * (`laps`, `fixesGz`, `imuGz`) when not a tombstone.
 */
export async function applyRemote(
  db: SqlDb,
  row: RemoteRow,
  detail: Pick<SessionPayload, 'laps' | 'fixesGz' | 'imuGz'> | null,
  now: number,
): Promise<void> {
  if (row.entity === 'profile') return;
  if (row.deletedAt != null) {
    await deleteLocal(db, row.entity, row.id);
    await unmarkUploaded(db, row.entity, row.id);
    return;
  }
  if (row.entity === 'track') {
    const t = row.data as Track;
    await db.runAsync(
      `INSERT INTO tracks (id, name, country, city, start_json, direction, splits_json, outline_json, length_m, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, country = excluded.country, city = excluded.city,
         start_json = excluded.start_json, direction = excluded.direction, splits_json = excluded.splits_json,
         outline_json = excluded.outline_json, length_m = excluded.length_m, source = excluded.source,
         updated_at = excluded.updated_at`,
      [
        row.id,
        t.name,
        t.country ?? null,
        t.city ?? null,
        JSON.stringify(t.start),
        t.direction ?? 0,
        JSON.stringify(t.splits ?? []),
        t.outline ? JSON.stringify(t.outline) : null,
        t.lengthM ?? null,
        t.source ?? 'user',
        t.createdAt ?? row.updatedAt,
        row.updatedAt,
      ],
    );
    await markUploaded(db, 'track', row.id, now);
    return;
  }
  if (row.entity === 'kart') {
    const k = row.data as Kart;
    await db.runAsync(
      `INSERT INTO karts (id, name, chassis, engine, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, chassis = excluded.chassis,
         engine = excluded.engine, notes = excluded.notes, updated_at = excluded.updated_at`,
      [
        row.id,
        k.name,
        k.chassis ?? null,
        k.engine ?? null,
        k.notes ?? null,
        k.createdAt ?? row.updatedAt,
        row.updatedAt,
      ],
    );
    await markUploaded(db, 'kart', row.id, now);
    return;
  }
  const d = row.data as Pick<SessionPayload, 'trackId' | 'startedAt' | 'summary'>;
  const s = d.summary;
  const fixes = detail?.fixesGz ? decodeFixes(detail.fixesGz) : null;
  const imu = detail?.imuGz ? decodeImu(detail.imuGz) : null;
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO sessions (id, track_id, started_at, ended_at, source, lap_count, best_lap_ms, theoretical_best_ms, consistency, setup_json, name, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET track_id = excluded.track_id, started_at = excluded.started_at,
         ended_at = excluded.ended_at, source = excluded.source, lap_count = excluded.lap_count,
         best_lap_ms = excluded.best_lap_ms, theoretical_best_ms = excluded.theoretical_best_ms,
         consistency = excluded.consistency, setup_json = excluded.setup_json, name = excluded.name,
         updated_at = excluded.updated_at`,
      [
        row.id,
        d.trackId ?? s.trackId ?? null,
        d.startedAt ?? s.startedAt,
        s.endedAt ?? null,
        s.source,
        s.lapCount ?? 0,
        s.bestLapMs ?? null,
        s.theoreticalBestMs ?? null,
        s.consistency ?? null,
        JSON.stringify(s.setup ?? {}),
        s.name ?? null,
        row.updatedAt,
      ],
    );
    if (detail?.laps) {
      await db.runAsync('DELETE FROM laps WHERE session_id = ?', [row.id]);
      for (const l of detail.laps) {
        await db.runAsync(
          `INSERT INTO laps (session_id, n, start_t, end_t, time_ms, distance_m, sector_json, max_speed, min_speed, valid, fix_start, fix_end)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row.id,
            l.n,
            l.startT,
            l.endT,
            l.timeMs,
            l.distanceM,
            JSON.stringify(l.sectorMs ?? []),
            l.maxSpeed,
            l.minSpeed,
            l.valid ? 1 : 0,
            l.fixRange[0],
            l.fixRange[1],
          ],
        );
      }
    }
    if (fixes) {
      await db.runAsync('DELETE FROM fixes WHERE session_id = ?', [row.id]);
      await insertFixes(db, row.id, fixes);
    }
    if (imu) {
      await db.runAsync('DELETE FROM imu WHERE session_id = ?', [row.id]);
      await insertImu(db, row.id, imu);
    }
  });
  const n = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM fixes WHERE session_id = ?',
    [row.id],
  );
  await markUploaded(db, 'session', row.id, now, n?.n ?? 0);
}
