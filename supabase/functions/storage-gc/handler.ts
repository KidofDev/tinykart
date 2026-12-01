import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { upstream } from '../_shared/errors.ts';
import type { ServiceContext, ServiceOptions } from '../_shared/http.ts';
import { parseJson } from '../_shared/validate.ts';

/** Appelée par pg_cron (heure) avec la clé secrète. `mode` : file de suppressions, ou orphelins. */
export const bodySchema = z
  .object({
    mode: z.enum(['queue', 'orphans']).default('queue'),
    limit: z.number().int().min(1).max(500).default(200),
  })
  .strict();

const BUCKETS = ['traces', 'avatars'] as const;
type Bucket = (typeof BUCKETS)[number];

/** `<uuid>/<fichier>` : ni `..`, ni `/` supplémentaire, ni nom commençant par `.` (S15). */
const PATH_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9_-][A-Za-z0-9._-]{0,119}$/;

export interface Claimed {
  id: number;
  bucket: string;
  path: string;
}

export interface GcReport {
  mode: 'queue' | 'orphans';
  claimed: number;
  removed: number;
  failed: number;
  /** Seulement en mode `orphans` : objets mis en file par la base. */
  enqueued?: number;
}

export async function runGc(ctx: ServiceContext): Promise<GcReport> {
  const { admin } = ctx;
  const { mode, limit } = await parseJson(ctx.req, bodySchema);

  let enqueued: number | undefined;
  if (mode === 'orphans') {
    // La base repère les orphelins (> 24 h sans session vivante / ≠ avatar_path) et les met en
    // file ; la suppression elle-même passe toujours par l'API Storage ci-dessous.
    const res = await admin.rpc('gc_enqueue_orphans');
    if (res.error) throw upstream('enqueueing orphans failed');
    enqueued = Number(res.data ?? 0);
  }

  const claim = await admin.rpc('gc_claim_deletions', { p_limit: limit });
  if (claim.error) throw upstream('claiming deletions failed');
  const rows = (claim.data ?? []) as Claimed[];

  const ok: number[] = [];
  const failed: { id: number; error: string }[] = [];
  const byBucket = new Map<Bucket, Claimed[]>();
  for (const row of rows) {
    if (!(BUCKETS as readonly string[]).includes(row.bucket) || !PATH_RE.test(row.path)) {
      failed.push({ id: row.id, error: 'invalid bucket or path' });
      continue;
    }
    const list = byBucket.get(row.bucket as Bucket) ?? [];
    list.push(row);
    byBucket.set(row.bucket as Bucket, list);
  }

  for (const [bucket, items] of byBucket) {
    const { error } = await removeAll(
      admin,
      bucket,
      items.map((r) => r.path),
    );
    for (const r of items) {
      if (error) failed.push({ id: r.id, error });
      else ok.push(r.id);
    }
  }

  if (rows.length > 0) {
    const ack = await admin.rpc('gc_ack_deletions', { p_ok: ok, p_failed: failed });
    if (ack.error) throw upstream('acknowledging deletions failed');
  }
  const report: GcReport = {
    mode,
    claimed: rows.length,
    removed: ok.length,
    failed: failed.length,
  };
  if (enqueued !== undefined) report.enqueued = enqueued;
  return report;
}

/** Supprimer un objet absent n'est pas une erreur : la file doit se vider (idempotence). */
async function removeAll(admin: SupabaseClient, bucket: Bucket, paths: string[]) {
  const { error } = await admin.storage.from(bucket).remove(paths);
  return { error: error ? String(error.message ?? 'remove failed').slice(0, 300) : null };
}

export const options: ServiceOptions = {
  name: 'storage-gc',
  methods: ['POST'],
  run: (ctx) => runGc(ctx),
};
