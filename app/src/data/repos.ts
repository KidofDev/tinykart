import type {
  GpsFix,
  GpsSourceKind,
  ImuSample,
  Kart,
  Lap,
  SessionSummary,
  SetupNotes,
  Track,
} from '@chrono/timing-core';

import type {
  Device,
  DevicesRepo,
  KartsRepo,
  SessionsRepo,
  SetupPreset,
  SetupPresetsRepo,
  SettingsRepo,
  StoredSession,
  TracksRepo,
} from '@/services/contracts';

import { markDirty } from './dirty';
import type { DbProvider, SqlValue } from './sql';

// ------------------------------------------------------------------ helpers
const json = (v: unknown): string => JSON.stringify(v ?? null);
function parse<T>(s: string | null | undefined, fallback: T): T {
  if (s == null) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

/** Rows per multi-row INSERT (stays well under SQLite's 999 bound-parameter floor). */
const CHUNK = 64;

/** Client clock for last-writer-wins (sessions, karts); never goes backwards within a run. */
let lastStamp = 0;
export function nextUpdatedAt(): number {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return lastStamp;
}

// ------------------------------------------------------------------ tracks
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
  public_track_id: string | null;
  created_at: number;
  updated_at: number;
}

const toTrack = (r: TrackRow): Track => ({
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

export function createTracksRepo(getDb: DbProvider): TracksRepo {
  return {
    async list() {
      const db = await getDb();
      const rows = await db.getAllAsync<TrackRow>(
        'SELECT * FROM tracks ORDER BY name COLLATE NOCASE',
        [],
      );
      return rows.map(toTrack);
    },
    async get(id) {
      const db = await getDb();
      const r = await db.getFirstAsync<TrackRow>('SELECT * FROM tracks WHERE id = ?', [id]);
      return r ? toTrack(r) : null;
    },
    async upsert(t) {
      const db = await getDb();
      await db.runAsync(
        `INSERT INTO tracks (id, name, country, city, start_json, direction, splits_json, outline_json, length_m, source, public_track_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, country = excluded.country, city = excluded.city,
           start_json = excluded.start_json, direction = excluded.direction, splits_json = excluded.splits_json,
           outline_json = excluded.outline_json, length_m = excluded.length_m, source = excluded.source,
           public_track_id = excluded.public_track_id, updated_at = excluded.updated_at`,
        [
          t.id,
          t.name,
          t.country ?? null,
          t.city ?? null,
          json(t.start),
          t.direction,
          json(t.splits),
          t.outline ? json(t.outline) : null,
          t.lengthM ?? null,
          t.source,
          t.publicTrackId ?? null,
          t.createdAt,
          t.updatedAt,
        ],
      );
      markDirty('track', t.id, 'upsert');
    },
    async remove(id) {
      const db = await getDb();
      const detached = await db.getAllAsync<{ id: string }>(
        'SELECT id FROM sessions WHERE track_id = ?',
        [id],
      );
      await db.withTransactionAsync(async () => {
        // Sessions are kept (they hold the driver's history) but detached from the track.
        await db.runAsync(
          'UPDATE sessions SET track_id = NULL, updated_at = ? WHERE track_id = ?',
          [nextUpdatedAt(), id],
        );
        await db.runAsync('DELETE FROM tracks WHERE id = ?', [id]);
      });
      markDirty('track', id, 'delete');
      for (const s of detached) markDirty('session', s.id, 'upsert');
    },
  };
}

// ------------------------------------------------------------------ sessions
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

interface FixRow {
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
}

interface ImuRow {
  t: number;
  ax: number;
  ay: number;
  az: number;
  gx: number | null;
  gy: number | null;
  gz: number | null;
}

const toSummary = (r: SessionRow): SessionSummary => ({
  id: r.id,
  trackId: r.track_id,
  startedAt: r.started_at,
  endedAt: r.ended_at,
  source: r.source as GpsSourceKind,
  lapCount: r.lap_count,
  bestLapMs: r.best_lap_ms,
  theoreticalBestMs: r.theoretical_best_ms,
  consistency: r.consistency,
  setup: parse<SetupNotes>(r.setup_json, {}),
  name: r.name,
});

const toLap = (r: LapRow): Lap => ({
  n: r.n,
  startT: r.start_t,
  endT: r.end_t,
  timeMs: r.time_ms,
  distanceM: r.distance_m,
  sectorMs: parse(r.sector_json, []),
  maxSpeed: r.max_speed,
  minSpeed: r.min_speed,
  valid: r.valid === 1,
  fixRange: [r.fix_start, r.fix_end],
});

const toFix = (r: FixRow): GpsFix => ({
  t: r.t,
  lat: r.lat,
  lon: r.lon,
  speed: r.speed,
  heading: r.heading,
  hAcc: r.hacc,
  alt: r.alt,
  sats: r.sats,
  fixType: r.fix_type,
  source: r.source as GpsSourceKind,
});

const toImu = (r: ImuRow): ImuSample => {
  const s: ImuSample = { t: r.t, ax: r.ax, ay: r.ay, az: r.az };
  if (r.gx != null) s.gx = r.gx;
  if (r.gy != null) s.gy = r.gy;
  if (r.gz != null) s.gz = r.gz;
  return s;
};

export function createSessionsRepo(getDb: DbProvider): SessionsRepo {
  /** next fix / imu index per session, cached after the first append. */
  const nextFix = new Map<string, number>();
  const nextImu = new Map<string, number>();

  async function nextIndex(
    cache: Map<string, number>,
    table: 'fixes' | 'imu',
    sessionId: string,
  ): Promise<number> {
    const cached = cache.get(sessionId);
    if (cached != null) return cached;
    const db = await getDb();
    const r = await db.getFirstAsync<{ m: number | null }>(
      `SELECT MAX(idx) AS m FROM ${table} WHERE session_id = ?`,
      [sessionId],
    );
    return r?.m == null ? 0 : r.m + 1;
  }

  const repo: SessionsRepo = {
    async list(opts) {
      const db = await getDb();
      const where = opts?.trackId ? 'WHERE track_id = ?' : '';
      const params: SqlValue[] = opts?.trackId ? [opts.trackId] : [];
      params.push(opts?.limit ?? -1, opts?.offset ?? 0);
      const rows = await db.getAllAsync<SessionRow>(
        `SELECT * FROM sessions ${where} ORDER BY started_at DESC LIMIT ? OFFSET ?`,
        params,
      );
      return rows.map(toSummary);
    },
    async get(id) {
      const db = await getDb();
      const r = await db.getFirstAsync<SessionRow>('SELECT * FROM sessions WHERE id = ?', [id]);
      if (!r) return null;
      const laps = await db.getAllAsync<LapRow>(
        'SELECT * FROM laps WHERE session_id = ? ORDER BY n',
        [id],
      );
      const s: StoredSession = { ...toSummary(r), laps: laps.map(toLap) };
      return s;
    },
    async create(s) {
      const db = await getDb();
      await db.runAsync(
        `INSERT INTO sessions (id, track_id, started_at, ended_at, source, lap_count, best_lap_ms, theoretical_best_ms, consistency, setup_json, name, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          s.id,
          s.trackId,
          s.startedAt,
          s.endedAt,
          s.source,
          s.lapCount,
          s.bestLapMs,
          s.theoreticalBestMs,
          s.consistency,
          json(s.setup ?? {}),
          s.name ?? null,
          nextUpdatedAt(),
        ],
      );
      nextFix.set(s.id, 0);
      nextImu.set(s.id, 0);
      markDirty('session', s.id, 'upsert');
    },
    async appendFixes(sessionId, fixes) {
      if (fixes.length === 0) return;
      const db = await getDb();
      let idx = await nextIndex(nextFix, 'fixes', sessionId);
      await db.withTransactionAsync(async () => {
        for (let i = 0; i < fixes.length; i += CHUNK) {
          const chunk = fixes.slice(i, i + CHUNK);
          const params: SqlValue[] = [];
          for (const f of chunk) {
            params.push(
              sessionId,
              idx++,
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
          }
          await db.runAsync(
            `INSERT INTO fixes (session_id, idx, t, lat, lon, speed, heading, hacc, alt, sats, fix_type, source) VALUES ${chunk
              .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
              .join(', ')}`,
            params,
          );
        }
      });
      nextFix.set(sessionId, idx);
    },
    async appendImu(sessionId, samples) {
      if (samples.length === 0) return;
      const db = await getDb();
      let idx = await nextIndex(nextImu, 'imu', sessionId);
      await db.withTransactionAsync(async () => {
        for (let i = 0; i < samples.length; i += CHUNK) {
          const chunk = samples.slice(i, i + CHUNK);
          const params: SqlValue[] = [];
          for (const s of chunk) {
            params.push(
              sessionId,
              idx++,
              s.t,
              s.ax,
              s.ay,
              s.az,
              s.gx ?? null,
              s.gy ?? null,
              s.gz ?? null,
            );
          }
          await db.runAsync(
            `INSERT INTO imu (session_id, idx, t, ax, ay, az, gx, gy, gz) VALUES ${chunk
              .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?)')
              .join(', ')}`,
            params,
          );
        }
      });
      nextImu.set(sessionId, idx);
    },
    async getFixes(sessionId) {
      const db = await getDb();
      const rows = await db.getAllAsync<FixRow>(
        'SELECT t, lat, lon, speed, heading, hacc, alt, sats, fix_type, source FROM fixes WHERE session_id = ? ORDER BY idx',
        [sessionId],
      );
      return rows.map(toFix);
    },
    async getImu(sessionId) {
      const db = await getDb();
      const rows = await db.getAllAsync<ImuRow>(
        'SELECT t, ax, ay, az, gx, gy, gz FROM imu WHERE session_id = ? ORDER BY idx',
        [sessionId],
      );
      return rows.map(toImu);
    },
    async finish(sessionId, laps, summary) {
      const db = await getDb();
      await db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM laps WHERE session_id = ?', [sessionId]);
        for (const l of laps) {
          await db.runAsync(
            `INSERT INTO laps (session_id, n, start_t, end_t, time_ms, distance_m, sector_json, max_speed, min_speed, valid, fix_start, fix_end)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              sessionId,
              l.n,
              l.startT,
              l.endT,
              l.timeMs,
              l.distanceM,
              json(l.sectorMs),
              l.maxSpeed,
              l.minSpeed,
              l.valid ? 1 : 0,
              l.fixRange[0],
              l.fixRange[1],
            ],
          );
        }
        await db.runAsync(
          `UPDATE sessions SET track_id = ?, ended_at = ?, source = ?, lap_count = ?, best_lap_ms = ?,
             theoretical_best_ms = ?, consistency = ?, setup_json = ?, name = ?, updated_at = ? WHERE id = ?`,
          [
            summary.trackId,
            summary.endedAt,
            summary.source,
            summary.lapCount,
            summary.bestLapMs,
            summary.theoreticalBestMs,
            summary.consistency,
            json(summary.setup ?? {}),
            summary.name ?? null,
            nextUpdatedAt(),
            sessionId,
          ],
        );
      });
      markDirty('session', sessionId, 'upsert');
    },
    async updateSetup(sessionId, setup) {
      const db = await getDb();
      await db.runAsync('UPDATE sessions SET setup_json = ?, updated_at = ? WHERE id = ?', [
        json(setup),
        nextUpdatedAt(),
        sessionId,
      ]);
      markDirty('session', sessionId, 'upsert');
    },
    async rename(sessionId, name) {
      const db = await getDb();
      const trimmed = name.trim();
      await db.runAsync('UPDATE sessions SET name = ?, updated_at = ? WHERE id = ?', [
        trimmed.length ? trimmed : null,
        nextUpdatedAt(),
        sessionId,
      ]);
      markDirty('session', sessionId, 'upsert');
    },
    async remove(id) {
      const db = await getDb();
      await db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM fixes WHERE session_id = ?', [id]);
        await db.runAsync('DELETE FROM imu WHERE session_id = ?', [id]);
        await db.runAsync('DELETE FROM laps WHERE session_id = ?', [id]);
        await db.runAsync('DELETE FROM sessions WHERE id = ?', [id]);
      });
      nextFix.delete(id);
      nextImu.delete(id);
      markDirty('session', id, 'delete');
    },
    async records() {
      const db = await getDb();
      const rows = await db.getAllAsync<{
        track_id: string;
        session_id: string;
        n: number;
        time_ms: number;
        started_at: number;
      }>(
        `SELECT s.track_id, l.session_id, l.n, l.time_ms, s.started_at
         FROM laps l JOIN sessions s ON s.id = l.session_id
         WHERE l.valid = 1 AND s.track_id IS NOT NULL
         ORDER BY l.time_ms ASC, s.started_at ASC`,
        [],
      );
      const best = new Map<
        string,
        { trackId: string; sessionId: string; lapN: number; timeMs: number; at: number }
      >();
      for (const r of rows) {
        if (best.has(r.track_id)) continue;
        best.set(r.track_id, {
          trackId: r.track_id,
          sessionId: r.session_id,
          lapN: r.n,
          timeMs: r.time_ms,
          at: r.started_at,
        });
      }
      return [...best.values()];
    },
  };
  return repo;
}

// ------------------------------------------------------------------ karts
interface KartRow {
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
}

export function createKartsRepo(getDb: DbProvider): KartsRepo {
  return {
    async list() {
      const db = await getDb();
      const rows = await db.getAllAsync<KartRow>(
        'SELECT id, name, chassis, engine, notes, kind, kart_type, rental_number, center_track_id, created_at FROM karts ORDER BY created_at',
        [],
      );
      return rows.map((r): Kart => ({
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
      }));
    },
    async upsert(k) {
      const db = await getDb();
      await db.runAsync(
        `INSERT INTO karts (id, name, chassis, engine, notes, kind, kart_type, rental_number, center_track_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, chassis = excluded.chassis,
           engine = excluded.engine, notes = excluded.notes, kind = excluded.kind,
           kart_type = excluded.kart_type, rental_number = excluded.rental_number,
           center_track_id = excluded.center_track_id, updated_at = excluded.updated_at`,
        [
          k.id,
          k.name,
          k.chassis ?? null,
          k.engine ?? null,
          k.notes ?? null,
          k.kind ?? null,
          k.kartType ?? null,
          k.rentalNumber ?? null,
          k.centerTrackId ?? null,
          k.createdAt,
          nextUpdatedAt(),
        ],
      );
      markDirty('kart', k.id, 'upsert');
    },
    async remove(id) {
      const db = await getDb();
      await db.runAsync('DELETE FROM karts WHERE id = ?', [id]);
      markDirty('kart', id, 'delete');
    },
  };
}

// ------------------------------------------------------------------ devices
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
}

export function createDevicesRepo(getDb: DbProvider): DevicesRepo {
  return {
    async list() {
      const db = await getDb();
      const rows = await db.getAllAsync<DeviceRow>(
        'SELECT id, serial, name, hw_rev, fw_version, protocol_version, features, last_seen_at, created_at FROM devices ORDER BY created_at',
        [],
      );
      return rows.map((r): Device => ({
        id: r.id,
        serial: r.serial,
        name: r.name,
        hwRev: r.hw_rev,
        fwVersion: r.fw_version,
        protocolVersion: r.protocol_version,
        features: r.features,
        lastSeenAt: r.last_seen_at,
        createdAt: r.created_at,
      }));
    },
    async upsert(d) {
      const db = await getDb();
      await db.runAsync(
        `INSERT INTO devices (id, serial, name, hw_rev, fw_version, protocol_version, features, last_seen_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET serial = excluded.serial, name = excluded.name,
           hw_rev = excluded.hw_rev, fw_version = excluded.fw_version,
           protocol_version = excluded.protocol_version, features = excluded.features,
           last_seen_at = excluded.last_seen_at, updated_at = excluded.updated_at`,
        [
          d.id,
          d.serial,
          d.name ?? null,
          d.hwRev ?? null,
          d.fwVersion ?? null,
          d.protocolVersion ?? null,
          d.features ?? null,
          d.lastSeenAt ?? null,
          d.createdAt,
          nextUpdatedAt(),
        ],
      );
      markDirty('device', d.id, 'upsert');
    },
    async remove(id) {
      const db = await getDb();
      await db.runAsync('DELETE FROM devices WHERE id = ?', [id]);
      markDirty('device', id, 'delete');
    },
  };
}

// ------------------------------------------------------------------ setup presets
export function createSetupPresetsRepo(getDb: DbProvider): SetupPresetsRepo {
  return {
    async list() {
      const db = await getDb();
      const rows = await db.getAllAsync<{
        id: string;
        name: string;
        kart_id: string | null;
        values_json: string;
        created_at: number;
      }>(
        'SELECT id, name, kart_id, values_json, created_at FROM setup_presets ORDER BY created_at',
        [],
      );
      return rows.map((r): SetupPreset => ({
        id: r.id,
        name: r.name,
        kartId: r.kart_id,
        values: parse<Record<string, unknown>>(r.values_json, {}),
        createdAt: r.created_at,
      }));
    },
    async upsert(p) {
      const db = await getDb();
      await db.runAsync(
        `INSERT INTO setup_presets (id, name, kart_id, values_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, kart_id = excluded.kart_id,
           values_json = excluded.values_json, updated_at = excluded.updated_at`,
        [p.id, p.name, p.kartId ?? null, json(p.values), p.createdAt, nextUpdatedAt()],
      );
      markDirty('setup_preset', p.id, 'upsert');
    },
    async remove(id) {
      const db = await getDb();
      await db.runAsync('DELETE FROM setup_presets WHERE id = ?', [id]);
      markDirty('setup_preset', id, 'delete');
    },
  };
}

// ------------------------------------------------------------------ settings
export function createSettingsRepo(getDb: DbProvider): SettingsRepo {
  return {
    async get<T>(key: string, fallback: T): Promise<T> {
      const db = await getDb();
      const r = await db.getFirstAsync<{ value: string }>(
        'SELECT value FROM settings WHERE key = ?',
        [key],
      );
      return r ? parse<T>(r.value, fallback) : fallback;
    },
    async set<T>(key: string, value: T): Promise<void> {
      const db = await getDb();
      await db.runAsync(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [key, json(value)],
      );
    },
  };
}
