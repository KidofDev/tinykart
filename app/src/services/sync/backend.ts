/**
 * Supabase transport for the sync engine (DATA_MODEL §3.2): `sync_push` (batches, one status per
 * element), `sync_pull` (every entity in one call, keyset cursor on the SERVER clock), Storage for
 * the CKT1 traces and `attach_trace`. RLS restricts everything to the signed-in user.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { SyncEntity } from '@/services/contracts';

import { SyncError, type Cursor, type PullPage, type PushResult, type SyncBackend } from './engine';
import { PROFILE_ID, type RemoteRow } from './local';

const BUCKET = 'traces';

interface PgError {
  message?: string;
  code?: string;
  status?: number;
  statusCode?: string | number;
}

/** Network failures surface as fetch TypeErrors ("Network request failed", "Failed to fetch"). */
export function classifySyncError(e: unknown): SyncError {
  if (e instanceof SyncError) return e;
  const err = (e ?? {}) as PgError;
  const msg = String(err.message ?? e ?? '');
  if (/network|failed to fetch|fetch failed|timeout|timed out|aborted/i.test(msg)) {
    return new SyncError('network', msg);
  }
  const status = Number(err.status ?? err.statusCode);
  if (
    err.code === '28000' ||
    err.code === 'PGRST301' ||
    err.code === 'PGRST303' ||
    status === 401 ||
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

const KNOWN: SyncEntity[] = ['profile', 'track', 'kart', 'session', 'device', 'setup_preset'];

interface PullChange {
  entity: string;
  id: string;
  updated_at: number | string;
  deleted_at: number | string | null;
  server_updated_at: string;
  data: unknown;
}

interface PullResponse {
  changes: PullChange[];
  cursors: Record<string, Cursor | null> | null;
  has_more: boolean;
  reset_required: boolean;
}

export function toRemote(c: PullChange): RemoteRow | null {
  if (!KNOWN.includes(c.entity as SyncEntity)) return null;
  const entity = c.entity as SyncEntity;
  return {
    entity,
    id: entity === 'profile' ? PROFILE_ID : c.id,
    updatedAt: Number(c.updated_at),
    deletedAt: c.deleted_at == null ? null : Number(c.deleted_at),
    serverUpdatedAt: c.server_updated_at,
    data: c.data ?? {},
  };
}

export function createSupabaseSyncBackend(client: SupabaseClient): SyncBackend {
  async function uid(): Promise<string> {
    const { data } = await client.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new SyncError('auth', 'no session');
    return id;
  }

  return {
    async pushBatch(recs) {
      const rows = await call<PushResult[] | null>(
        client.rpc('sync_push', {
          p_changes: recs.map((r) => ({
            entity: r.entity,
            id: r.id,
            updated_at: r.updatedAt,
            deleted_at: r.deletedAt,
            payload: r.payload,
          })),
        }),
      );
      return recs.map((r, i) => {
        const hit = (rows ?? [])[i] as (PushResult & { entity?: string; id?: string }) | undefined;
        // results come back in input order; anything unreadable counts as a server failure
        if (!hit || (hit.id != null && hit.id !== r.id)) {
          return { status: 'rejected', error: 'invalid' } as PushResult;
        }
        return { status: hit.status, error: hit.error };
      });
    },

    async pull(cursors, limit): Promise<PullPage> {
      const res = await call<PullResponse>(
        client.rpc('sync_pull', { p_cursors: cursors, p_limit: limit }),
      );
      const changes: RemoteRow[] = [];
      for (const c of res.changes ?? []) {
        const r = toRemote(c);
        if (r) changes.push(r);
      }
      return {
        changes,
        cursors: res.cursors ?? {},
        hasMore: res.has_more === true,
        resetRequired: res.reset_required === true,
      };
    },

    async uploadTrace(sessionId, bytes) {
      const id = await uid();
      await call(
        client.storage.from(BUCKET).upload(`${id}/${sessionId}.ckt`, bytes, {
          contentType: 'application/octet-stream',
          upsert: true,
        }),
      );
    },

    async attachTrace(a) {
      await call(
        client.rpc('attach_trace', {
          p_session_id: a.sessionId,
          p_sha256: a.sha256,
          p_bytes: a.bytes,
          p_fix_count: a.fixCount,
          p_imu_count: a.imuCount,
          p_format: 'ckt1',
        }),
      );
    },

    async downloadTrace(path) {
      const blob = await call<Blob>(client.storage.from(BUCKET).download(path));
      return new Uint8Array(await blob.arrayBuffer());
    },

    async exportAll() {
      // Edge Function `export-data`: every table of the account + links to the trace files
      // (valid a few minutes). Projects without the function fall back to reading the tables.
      let res: { data: unknown; error: unknown } | null = null;
      try {
        res = await client.functions.invoke('export-data', { body: { traceLinks: true } });
      } catch (e) {
        throw classifySyncError(e);
      }
      if (!res.error && res.data != null) {
        const data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
        return data as Record<string, unknown>;
      }
      const status = (res.error as { context?: { status?: number } } | null)?.context?.status;
      if (status !== 404) {
        const err = res.error as { name?: string; message?: string };
        throw classifySyncError(
          err?.name === 'FunctionsFetchError' ? { message: 'network: ' + err.message } : err,
        );
      }
      const out: Record<string, unknown> = {};
      for (const t of [
        'profiles',
        'tracks',
        'karts',
        'sessions',
        'laps',
        'setups',
        'devices',
        'setup_presets',
      ]) {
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
