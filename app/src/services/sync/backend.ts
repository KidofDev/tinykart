/**
 * Supabase transport for the sync engine: `rpc('sync_upsert')` to push, keyset pagination on the
 * server cursor `server_updated_at` to pull. RLS restricts every query to the signed-in user.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Lap } from '@chrono/timing-core';

import type { SyncEntity } from '@/services/contracts';

import { SyncError, type Cursor, type SyncBackend } from './engine';
import { PROFILE_ID, type RemoteRow } from './local';

const TABLE: Record<SyncEntity, string> = {
  profile: 'profiles',
  track: 'tracks',
  kart: 'karts',
  session: 'sessions',
};

interface PgError {
  message?: string;
  code?: string;
  status?: number;
}

/** Network failures surface as fetch TypeErrors ("Network request failed", "Failed to fetch"). */
export function classifySyncError(e: unknown): SyncError {
  if (e instanceof SyncError) return e;
  const err = (e ?? {}) as PgError;
  const msg = String(err.message ?? e ?? '');
  if (/network|failed to fetch|fetch failed|timeout|timed out|aborted/i.test(msg)) {
    return new SyncError('network', msg);
  }
  if (
    err.code === '28000' ||
    err.code === 'PGRST301' ||
    err.code === 'PGRST303' ||
    /jwt/i.test(msg)
  ) {
    return new SyncError('auth', msg);
  }
  return new SyncError('server', msg);
}

async function call<T>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  let res: { data: unknown; error: unknown };
  try {
    res = await p;
  } catch (e) {
    throw classifySyncError(e);
  }
  if (res.error) throw classifySyncError(res.error);
  return res.data as T;
}

/** PostgREST `or` filter values must be double-quoted when they hold `,.:()`. */
const q = (v: string) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

interface Row {
  id: string;
  updated_at: number | string;
  deleted_at?: number | string | null;
  server_updated_at: string;
  [k: string]: unknown;
}

function toRemote(entity: SyncEntity, r: Row): RemoteRow {
  const base = {
    entity,
    id: entity === 'profile' ? PROFILE_ID : r.id,
    updatedAt: Number(r.updated_at),
    deletedAt: r.deleted_at == null ? null : Number(r.deleted_at),
    serverUpdatedAt: r.server_updated_at,
  };
  if (entity === 'profile') {
    return {
      ...base,
      data: {
        firstName: r.first_name ?? '',
        level: r.level ?? null,
        kartType: r.kart_type ?? null,
        category: r.category ?? '',
        units: r.units ?? 'kmh',
        updatedAt: Number(r.updated_at),
      },
    };
  }
  if (entity === 'session') {
    return {
      ...base,
      data: { trackId: r.track_id ?? null, startedAt: Number(r.started_at), summary: r.summary },
    };
  }
  return { ...base, data: r.data };
}

export function createSupabaseSyncBackend(client: SupabaseClient): SyncBackend {
  return {
    async push(r) {
      const data = await call<boolean>(
        client.rpc('sync_upsert', {
          entity: r.entity,
          row_id: r.id,
          payload: r.payload,
          row_updated_at: r.updatedAt,
          row_deleted_at: r.deletedAt,
        }),
      );
      return data === true;
    },
    async pull(entity, cursor: Cursor | null, limit) {
      const cols: string =
        entity === 'session'
          ? 'id, track_id, started_at, summary, updated_at, deleted_at, server_updated_at'
          : '*';
      let query = client.from(TABLE[entity]).select(cols);
      if (cursor) {
        query = query.or(
          `server_updated_at.gt.${q(cursor.at)},and(server_updated_at.eq.${q(cursor.at)},id.gt.${q(
            entity === 'profile' ? '' : cursor.id,
          )})`,
        );
      }
      const rows = await call<Row[] | null>(
        query.order('server_updated_at', { ascending: true }).order('id').limit(limit),
      );
      return (rows ?? []).map((r) => toRemote(entity, r));
    },
    async sessionDetail(id) {
      const laps = await call<{ data: Lap }[] | null>(
        client.from('laps').select('data').eq('session_id', id).order('n'),
      );
      const blob = await call<{ fixes_gz: string | null; imu_gz: string | null } | null>(
        client.from('sessions').select('fixes_gz, imu_gz').eq('id', id).maybeSingle(),
      );
      return {
        laps: (laps ?? []).map((l) => l.data),
        fixesGz: blob?.fixes_gz ?? undefined,
        imuGz: blob?.imu_gz ?? undefined,
      };
    },
    async exportAll() {
      const out: Record<string, unknown> = {};
      for (const t of ['profiles', 'tracks', 'karts', 'sessions', 'laps', 'setups']) {
        out[t] = await call<unknown[] | null>(client.from(t).select('*'));
      }
      const user = await client.auth.getUser();
      out.account = user.data.user
        ? {
            id: user.data.user.id,
            email: user.data.user.email ?? null,
            createdAt: user.data.user.created_at,
          }
        : null;
      return out;
    },
  };
}
