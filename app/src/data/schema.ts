import type { SqlDb } from './sql';

/**
 * Ordered migrations. Migration i brings the DB from user_version i to i+1.
 * Never edit a shipped migration: append a new one.
 */
export const MIGRATIONS: readonly string[] = [
  // v1 — initial schema
  `
  CREATE TABLE IF NOT EXISTS tracks (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    country TEXT,
    city TEXT,
    start_json TEXT NOT NULL,
    direction INTEGER NOT NULL DEFAULT 0,
    splits_json TEXT NOT NULL DEFAULT '[]',
    outline_json TEXT,
    length_m REAL,
    source TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY NOT NULL,
    track_id TEXT,
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    source TEXT NOT NULL,
    lap_count INTEGER NOT NULL DEFAULT 0,
    best_lap_ms REAL,
    theoretical_best_ms REAL,
    consistency REAL,
    setup_json TEXT NOT NULL DEFAULT '{}',
    name TEXT
  );
  CREATE INDEX IF NOT EXISTS sessions_by_track ON sessions (track_id, started_at DESC);
  CREATE INDEX IF NOT EXISTS sessions_by_date ON sessions (started_at DESC);
  CREATE TABLE IF NOT EXISTS laps (
    session_id TEXT NOT NULL,
    n INTEGER NOT NULL,
    start_t REAL NOT NULL,
    end_t REAL NOT NULL,
    time_ms REAL NOT NULL,
    distance_m REAL NOT NULL,
    sector_json TEXT NOT NULL,
    max_speed REAL NOT NULL,
    min_speed REAL NOT NULL,
    valid INTEGER NOT NULL,
    fix_start INTEGER NOT NULL,
    fix_end INTEGER NOT NULL,
    PRIMARY KEY (session_id, n)
  );
  CREATE TABLE IF NOT EXISTS fixes (
    session_id TEXT NOT NULL,
    idx INTEGER NOT NULL,
    t REAL NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    speed REAL,
    heading REAL,
    hacc REAL,
    alt REAL,
    sats INTEGER,
    fix_type INTEGER,
    source TEXT NOT NULL,
    PRIMARY KEY (session_id, idx)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS imu (
    session_id TEXT NOT NULL,
    idx INTEGER NOT NULL,
    t REAL NOT NULL,
    ax REAL NOT NULL,
    ay REAL NOT NULL,
    az REAL NOT NULL,
    gx REAL,
    gy REAL,
    gz REAL,
    PRIMARY KEY (session_id, idx)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS karts (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    chassis TEXT,
    engine TEXT,
    notes TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  `,
  // v2 — cloud sync (mission improve): client `updated_at` (epoch ms, LWW) on sessions and karts,
  // persistent offline queue, per-item upload markers and sync metadata (cursors, owner).
  `
  ALTER TABLE sessions ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
  UPDATE sessions SET updated_at = COALESCE(ended_at, started_at);
  ALTER TABLE karts ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
  UPDATE karts SET updated_at = created_at;
  CREATE TABLE IF NOT EXISTS sync_outbox (
    entity TEXT NOT NULL,
    id TEXT NOT NULL,
    op TEXT NOT NULL,
    queued_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (entity, id)
  );
  CREATE TABLE IF NOT EXISTS sync_uploaded (
    entity TEXT NOT NULL,
    id TEXT NOT NULL,
    uploaded_at INTEGER NOT NULL,
    -- sessions: number of GPS fixes already sent (raw fixes are re-sent only when it changes)
    fixes INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (entity, id)
  );
  CREATE TABLE IF NOT EXISTS sync_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  `,
  // v3 — sync v2 (mission backend): compressed GPS traces travel through Storage (format CKT1),
  // not through the sync RPCs. One row per session whose trace waits to be uploaded ('up') or
  // downloaded ('down'); resumable, retried with a counter.
  `
  CREATE TABLE IF NOT EXISTS sync_traces (
    session_id TEXT PRIMARY KEY NOT NULL,
    direction TEXT NOT NULL,
    path TEXT,
    sha256 TEXT,
    bytes INTEGER NOT NULL DEFAULT 0,
    fix_count INTEGER NOT NULL DEFAULT 0,
    imu_count INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0,
    queued_at INTEGER NOT NULL
  );
  `,
  // v4 — backend entities (DATA_MODEL §2.2-2.4, §2.8): rental karts, public circuit link, the
  // KartBox devices seen by this account and reusable setup presets (all synchronised).
  `
  ALTER TABLE karts ADD COLUMN kind TEXT;
  ALTER TABLE karts ADD COLUMN kart_type TEXT;
  ALTER TABLE karts ADD COLUMN rental_number TEXT;
  ALTER TABLE karts ADD COLUMN center_track_id TEXT;
  ALTER TABLE tracks ADD COLUMN public_track_id TEXT;
  -- why the server refused an item (shown in the account screen once it is out of retries)
  ALTER TABLE sync_outbox ADD COLUMN last_error TEXT;
  CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY NOT NULL,
    serial TEXT NOT NULL,
    name TEXT,
    hw_rev INTEGER,
    fw_version TEXT,
    protocol_version INTEGER,
    features INTEGER,
    last_seen_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS setup_presets (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    kart_id TEXT,
    values_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

/** Applies pending migrations, each in its own transaction, tracked by PRAGMA user_version. */
export async function migrate(db: SqlDb): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    const sql = MIGRATIONS[version]!;
    const next = version + 1;
    await db.withTransactionAsync(async () => {
      await db.execAsync(sql);
      await db.execAsync(`PRAGMA user_version = ${next}`);
    });
    version = next;
  }
  return version;
}

/**
 * Deletes every row (Settings → Data → erase everything). Schema is kept. The local sync state
 * goes too (queue, upload markers, cursors): the cloud copy is untouched and comes back on the
 * next sync when an account is signed in.
 */
export async function clearAll(db: SqlDb): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.execAsync(
      'DELETE FROM fixes; DELETE FROM imu; DELETE FROM laps; DELETE FROM sessions; DELETE FROM tracks; DELETE FROM karts; DELETE FROM settings; DELETE FROM sync_outbox; DELETE FROM sync_uploaded; DELETE FROM sync_meta; DELETE FROM sync_traces; DELETE FROM devices; DELETE FROM setup_presets;',
    );
  });
}
