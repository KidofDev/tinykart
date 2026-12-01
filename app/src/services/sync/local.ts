/**
 * Local side of the sync: offline queue (`sync_outbox`), upload markers (`sync_uploaded`),
 * metadata (`sync_meta`), payload building and last-writer-wins application of remote rows.
 *
 * Remote rows are written with plain SQL (never through the repos) so applying a pull does not
 * mark the rows dirty again.
 */
import type { GpsFix, ImuSample, Kart, Lap, SessionSummary, Track } from '@chrono/timing-core';

import type { SqlDb, SqlValue } from '@/data/sql';
import type { SyncEntity, SyncFailure } from '@/services/contracts';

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
}

/** Trace descriptor attached to a pulled session (`sync_pull` -> data.trace). */
export interface RemoteTrace {
  path: string;
  sha256: string;
  bytes: number;
  fixCount: number;
  imuCount: number;
  format: string;
}

/** One remote row, as pulled (session details fetched separately). */
export interface RemoteRow {
  entity: SyncEntity;
  id: string;
  updatedAt: number;
  deletedAt: number | null;
  serverUpdatedAt: string;
  /** track: Track · kart: Kart · session: { trackId, startedAt, summary, laps, trace } · profile */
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

/** attempts after which an item stops being retried and is reported as a failure */
export const MAX_ATTEMPTS = 5;

/** One more failed attempt; `fatal` (the server said it can never work) uses them all at once. */
export async function failOutbox(
  db: SqlDb,
  item: OutboxItem,
  error: string | null = null,
  fatal = false,
): Promise<void> {
  await db.runAsync(
    `UPDATE sync_outbox SET attempts = ${fatal ? '?' : 'attempts + 1'}, last_error = ?
     WHERE entity = ? AND id = ?`,
    fatal ? [MAX_ATTEMPTS, error, item.entity, item.id] : [error, item.entity, item.id],
  );
}

/** Items still being retried (failures are counted by `listFailures`). */
export async function countOutbox(db: SqlDb): Promise<number> {
  const r = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM sync_outbox WHERE attempts < ?',
    [MAX_ATTEMPTS],
  );
  return r?.n ?? 0;
}

/** Outbox items and traces that ran out of attempts. */
export async function listFailures(db: SqlDb): Promise<SyncFailure[]> {
  const items = await db.getAllAsync<{ entity: SyncEntity; id: string; last_error: string | null }>(
    'SELECT entity, id, last_error FROM sync_outbox WHERE attempts >= ? ORDER BY queued_at',
    [MAX_ATTEMPTS],
  );
  const traces = await db.getAllAsync<{ session_id: string }>(
    'SELECT session_id FROM sync_traces WHERE attempts >= ? ORDER BY queued_at',
    [MAX_ATTEMPTS],
  );
  return [
    ...items.map((r): SyncFailure => ({ entity: r.entity, id: r.id, error: r.last_error })),
    ...traces.map((r): SyncFailure => ({ entity: 'session', id: r.session_id, error: 'trace' })),
  ];
}

/** Gives every failed item a fresh set of attempts. */
export async function retryFailures(db: SqlDb): Promise<void> {
  await db.runAsync('UPDATE sync_outbox SET attempts = 0, last_error = NULL WHERE attempts >= ?', [
    MAX_ATTEMPTS,
  ]);
  await db.runAsync('UPDATE sync_traces SET attempts = 0 WHERE attempts >= ?', [MAX_ATTEMPTS]);
}

/** Forgets the failed items (the local data stays; a later edit queues the item again). */
export async function dismissFailures(db: SqlDb): Promise<void> {
  await db.runAsync('DELETE FROM sync_outbox WHERE attempts >= ?', [MAX_ATTEMPTS]);
  await db.runAsync('DELETE FROM sync_traces WHERE attempts >= ?', [MAX_ATTEMPTS]);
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
      'DELETE FROM sync_outbox; DELETE FROM sync_uploaded; DELETE FROM sync_meta; DELETE FROM sync_traces;',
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
  const devices = await db.getAllAsync<{ id: string; serial: string }>(
    `SELECT id, serial FROM devices WHERE id NOT IN
       (SELECT id FROM sync_uploaded WHERE entity = 'device') ORDER BY created_at`,
    [],
  );
  const presets = await db.getAllAsync<{ id: string; name: string }>(
    `SELECT id, name FROM setup_presets WHERE id NOT IN
       (SELECT id FROM sync_uploaded WHERE entity = 'setup_preset') ORDER BY created_at`,
    [],
  );
  return [
    ...devices.map((r) => ({ entity: 'device' as const, id: r.id, label: r.serial })),
    ...presets.map((r) => ({ entity: 'setup_preset' as const, id: r.id, label: r.name })),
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
  public_track_id?: string | null;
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
  ...(r.public_track_id ? { publicTrackId: r.public_track_id } : {}),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

interface DeviceRow {
  id: string;
  serial: string;
  name: string | null;
  hw_rev: number | null;
  fw_version: string | null;
  protocol_version: number | null;
  features: number | null;
  last_seen_at: number | null;
  created_at: number;
  updated_at: number;
}

interface PresetRow {
  id: string;
  name: string;
  kart_id: string | null;
  values_json: string;
  created_at: number;
  updated_at: number;
}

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
      kind: string | null;
      kart_type: string | null;
      rental_number: string | null;
      center_track_id: string | null;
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
      ...(r.kind ? { kind: r.kind as Kart['kind'] } : {}),
      ...(r.kart_type ? { kartType: r.kart_type as Kart['kartType'] } : {}),
      ...(r.rental_number ? { rentalNumber: r.rental_number } : {}),
      ...(r.center_track_id ? { centerTrackId: r.center_track_id } : {}),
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
  if (entity === 'device') {
    const r = await db.getFirstAsync<DeviceRow>('SELECT * FROM devices WHERE id = ?', [id]);
    if (!r) return null;
    return {
      entity,
      id,
      payload: {
        serial: r.serial,
        name: r.name,
        hwRev: r.hw_rev,
        fwVersion: r.fw_version,
        protocolVersion: r.protocol_version,
        features: r.features,
        lastSeenAt: r.last_seen_at,
      },
      updatedAt: r.updated_at,
      deletedAt: null,
      label: r.serial,
    };
  }
  if (entity === 'setup_preset') {
    const r = await db.getFirstAsync<PresetRow>('SELECT * FROM setup_presets WHERE id = ?', [id]);
    if (!r) return null;
    return {
      entity,
      id,
      payload: { name: r.name, kartId: r.kart_id, values: parse(r.values_json, {}) },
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
  // raw fixes/IMU never travel in the payload: the trace goes through Storage (see traces)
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
  return {
    entity,
    id,
    payload: payload as unknown as Record<string, unknown>,
    updatedAt: r.updated_at,
    deletedAt: null,
    label: r.name ?? '',
  };
}

// ------------------------------------------------------------------ remote → local (LWW)
async function localUpdatedAt(
  db: SqlDb,
  entity: Exclude<SyncEntity, 'profile'>,
  id: string,
): Promise<number | null> {
  const table = {
    track: 'tracks',
    kart: 'karts',
    session: 'sessions',
    device: 'devices',
    setup_preset: 'setup_presets',
  }[entity];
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
    } else if (entity === 'device') {
      await db.runAsync('DELETE FROM devices WHERE id = ?', [id]);
    } else if (entity === 'setup_preset') {
      await db.runAsync('DELETE FROM setup_presets WHERE id = ?', [id]);
    } else {
      await db.runAsync('DELETE FROM karts WHERE id = ?', [id]);
    }
    await db.runAsync('DELETE FROM sync_outbox WHERE entity = ? AND id = ?', [entity, id]);
  });
}

/**
 * Writes one remote row locally (call after `remoteWins`). A session carries its laps; its GPS
 * trace is downloaded afterwards (`sync_traces`), never inline.
 */
export async function applyRemote(db: SqlDb, row: RemoteRow, now: number): Promise<void> {
  if (row.entity === 'profile') return;
  if (row.deletedAt != null) {
    await deleteLocal(db, row.entity, row.id);
    await unmarkUploaded(db, row.entity, row.id);
    return;
  }
  if (row.entity === 'track') {
    const t = row.data as Track;
    await db.runAsync(
      `INSERT INTO tracks (id, name, country, city, start_json, direction, splits_json, outline_json, length_m, source, public_track_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, country = excluded.country, city = excluded.city,
         start_json = excluded.start_json, direction = excluded.direction, splits_json = excluded.splits_json,
         outline_json = excluded.outline_json, length_m = excluded.length_m, source = excluded.source,
         public_track_id = excluded.public_track_id, updated_at = excluded.updated_at`,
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
        t.publicTrackId ?? null,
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
      `INSERT INTO karts (id, name, chassis, engine, notes, kind, kart_type, rental_number, center_track_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, chassis = excluded.chassis,
         engine = excluded.engine, notes = excluded.notes, kind = excluded.kind,
         kart_type = excluded.kart_type, rental_number = excluded.rental_number,
         center_track_id = excluded.center_track_id, updated_at = excluded.updated_at`,
      [
        row.id,
        k.name,
        k.chassis ?? null,
        k.engine ?? null,
        k.notes ?? null,
        k.kind ?? null,
        k.kartType ?? null,
        k.rentalNumber ?? null,
        k.centerTrackId ?? null,
        k.createdAt ?? row.updatedAt,
        row.updatedAt,
      ],
    );
    await markUploaded(db, 'kart', row.id, now);
    return;
  }
  if (row.entity === 'device') {
    const d = row.data as Record<string, unknown>;
    await db.runAsync(
      `INSERT INTO devices (id, serial, name, hw_rev, fw_version, protocol_version, features, last_seen_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET serial = excluded.serial, name = excluded.name,
         hw_rev = excluded.hw_rev, fw_version = excluded.fw_version,
         protocol_version = excluded.protocol_version, features = excluded.features,
         last_seen_at = excluded.last_seen_at, updated_at = excluded.updated_at`,
      [
        row.id,
        String(d.serial ?? ''),
        (d.name as string | null) ?? null,
        (d.hwRev as number | null) ?? null,
        (d.fwVersion as string | null) ?? null,
        (d.protocolVersion as number | null) ?? null,
        (d.features as number | null) ?? null,
        (d.lastSeenAt as number | null) ?? null,
        row.updatedAt,
        row.updatedAt,
      ],
    );
    await markUploaded(db, 'device', row.id, now);
    return;
  }
  if (row.entity === 'setup_preset') {
    const d = row.data as { name?: string; kartId?: string | null; values?: unknown };
    await db.runAsync(
      `INSERT INTO setup_presets (id, name, kart_id, values_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, kart_id = excluded.kart_id,
         values_json = excluded.values_json, updated_at = excluded.updated_at`,
      [
        row.id,
        d.name ?? '',
        d.kartId ?? null,
        JSON.stringify(d.values ?? {}),
        row.updatedAt,
        row.updatedAt,
      ],
    );
    await markUploaded(db, 'setup_preset', row.id, now);
    return;
  }
  const d = row.data as Pick<SessionPayload, 'trackId' | 'startedAt' | 'summary' | 'laps'>;
  const s = d.summary;
  const detail = { laps: d.laps ?? null };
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
    if (detail.laps) {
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
  });
  const n = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM fixes WHERE session_id = ?',
    [row.id],
  );
  await markUploaded(db, 'session', row.id, now, n?.n ?? 0);
}

// ------------------------------------------------------------------ traces (Storage, CKT1)
export interface TraceJob {
  sessionId: string;
  direction: 'up' | 'down';
  path: string | null;
  sha256: string | null;
  bytes: number;
  fixCount: number;
  imuCount: number;
  attempts: number;
}

export async function localFixCount(db: SqlDb, sessionId: string): Promise<number> {
  const r = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM fixes WHERE session_id = ?',
    [sessionId],
  );
  return r?.n ?? 0;
}

/** Fix count of the trace already attached for this session (null = never uploaded). */
export async function attachedFixCount(db: SqlDb, sessionId: string): Promise<number | null> {
  return uploadedFixes(db, sessionId);
}

export async function queueTrace(
  db: SqlDb,
  job: Omit<TraceJob, 'attempts'>,
  now: number,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO sync_traces (session_id, direction, path, sha256, bytes, fix_count, imu_count, attempts, queued_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
     ON CONFLICT(session_id) DO UPDATE SET direction = excluded.direction, path = excluded.path,
       sha256 = excluded.sha256, bytes = excluded.bytes, fix_count = excluded.fix_count,
       imu_count = excluded.imu_count, attempts = 0, queued_at = excluded.queued_at`,
    [
      job.sessionId,
      job.direction,
      job.path,
      job.sha256,
      job.bytes,
      job.fixCount,
      job.imuCount,
      now,
    ],
  );
}

export async function listTraceJobs(db: SqlDb): Promise<TraceJob[]> {
  const rows = await db.getAllAsync<{
    session_id: string;
    direction: 'up' | 'down';
    path: string | null;
    sha256: string | null;
    bytes: number;
    fix_count: number;
    imu_count: number;
    attempts: number;
  }>('SELECT * FROM sync_traces ORDER BY queued_at', []);
  return rows.map((r) => ({
    sessionId: r.session_id,
    direction: r.direction,
    path: r.path,
    sha256: r.sha256,
    bytes: r.bytes,
    fixCount: r.fix_count,
    imuCount: r.imu_count,
    attempts: r.attempts,
  }));
}

export async function dropTraceJob(db: SqlDb, sessionId: string): Promise<void> {
  await db.runAsync('DELETE FROM sync_traces WHERE session_id = ?', [sessionId]);
}

export async function failTraceJob(db: SqlDb, sessionId: string): Promise<void> {
  await db.runAsync('UPDATE sync_traces SET attempts = attempts + 1 WHERE session_id = ?', [
    sessionId,
  ]);
}

export async function countTraceJobs(db: SqlDb): Promise<number> {
  const r = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM sync_traces WHERE attempts < ?',
    [MAX_ATTEMPTS],
  );
  return r?.n ?? 0;
}

/** Raw GPS + IMU of a session, in index order (what the CKT1 file holds). */
export async function loadTrace(
  db: SqlDb,
  sessionId: string,
): Promise<{ fixes: GpsFix[]; imu: ImuSample[] }> {
  const fx = await db.getAllAsync<{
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
    [sessionId],
  );
  const im = await db.getAllAsync<{
    t: number;
    ax: number;
    ay: number;
    az: number;
    gx: number | null;
    gy: number | null;
    gz: number | null;
  }>('SELECT t, ax, ay, az, gx, gy, gz FROM imu WHERE session_id = ? ORDER BY idx', [sessionId]);
  return {
    fixes: fx.map((f): GpsFix => ({
      t: f.t,
      lat: f.lat,
      lon: f.lon,
      speed: f.speed,
      heading: f.heading,
      hAcc: f.hacc,
      alt: f.alt,
      sats: f.sats,
      fixType: f.fix_type,
      source: f.source as GpsFix['source'],
    })),
    imu: im.map((r): ImuSample => {
      const s: ImuSample = { t: r.t, ax: r.ax, ay: r.ay, az: r.az };
      if (r.gx != null) s.gx = r.gx;
      if (r.gy != null) s.gy = r.gy;
      if (r.gz != null) s.gz = r.gz;
      return s;
    }),
  };
}

/** Stores a downloaded trace and records it as attached (so it is not uploaded again). */
export async function replaceTrace(
  db: SqlDb,
  sessionId: string,
  fixes: GpsFix[],
  imu: ImuSample[],
  now: number,
): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM fixes WHERE session_id = ?', [sessionId]);
    await insertFixes(db, sessionId, fixes);
    await db.runAsync('DELETE FROM imu WHERE session_id = ?', [sessionId]);
    await insertImu(db, sessionId, imu);
  });
  await markUploaded(db, 'session', sessionId, now, fixes.length);
}

export async function sessionExists(db: SqlDb, sessionId: string): Promise<boolean> {
  return (await localUpdatedAt(db, 'session', sessionId)) != null;
}
