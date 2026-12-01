import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  isMissingRelation,
  ownerFilter,
  USER_BUCKETS,
  USER_TABLES,
  type UserBucket,
} from '../_shared/account-data.ts';
import { ApiError, upstream } from '../_shared/errors.ts';
import type { FunctionContext, FunctionOptions } from '../_shared/http.ts';
import { isUuid, parseJson } from '../_shared/validate.ts';

/** `confirm: true` obligatoire : une requête sans intention explicite ne supprime rien. */
export const bodySchema = z.object({ confirm: z.literal(true) }).strict();

const PAGE = 100;
const MAX_PAGES = 200;

export interface DeleteReport {
  status: 'deleted';
  /** `true` si le compte n'existait déjà plus (nouvel appel après un succès). */
  alreadyDeleted: boolean;
  deletedAt: string;
  storage: Record<UserBucket, { removed: number; remaining: number }>;
  /** Lignes restantes par table : toutes à 0 quand la suppression est complète. */
  tables: Record<string, number>;
  /** Tables absentes de la base (migration non appliquée), non vérifiables. */
  tablesNotPresent: string[];
  verified: true;
}

/** Vide `<bucket>/<userId>/` en listant puis supprimant par pages ; renvoie le nombre supprimé. */
async function emptyFolder(admin: SupabaseClient, bucket: UserBucket, userId: string) {
  const store = admin.storage.from(bucket);
  let removed = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await store.list(userId, { limit: PAGE, offset: 0 });
    if (error) throw upstream(`storage list failed (${bucket})`);
    // `id` null = « dossier » virtuel : on ne supprime que les fichiers.
    const files = (data ?? []).filter((o) => o.id !== null).map((o) => `${userId}/${o.name}`);
    if (files.length === 0) return removed;
    const res = await store.remove(files);
    if (res.error) throw upstream(`storage remove failed (${bucket})`);
    if ((res.data ?? []).length === 0)
      throw upstream(`storage remove made no progress (${bucket})`);
    removed += res.data.length;
  }
  throw upstream(`storage folder too large to empty in one call (${bucket})`);
}

async function countRemaining(admin: SupabaseClient, bucket: UserBucket, userId: string) {
  const { data, error } = await admin.storage.from(bucket).list(userId, { limit: 1 });
  if (error) throw upstream(`storage verification failed (${bucket})`);
  return (data ?? []).filter((o) => o.id !== null).length;
}

async function isUserGone(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (!error) return false;
  const status = (error as { status?: number }).status;
  const code = (error as { code?: string }).code;
  if (status === 404 || code === 'user_not_found') return true;
  throw upstream('auth deletion failed');
}

export async function deleteAccount(ctx: FunctionContext): Promise<DeleteReport> {
  const { userId, admin } = ctx;
  if (!isUuid(userId)) throw new ApiError(401, 'unauthorized', 'invalid subject');
  await parseJson(ctx.req, bodySchema);
  await ctx.rateLimit.hit(userId, 'delete-account', 5, 3600);

  // 1. Fichiers d'abord : une fois l'utilisateur supprimé, plus rien ne les relierait à lui.
  const storage = {} as DeleteReport['storage'];
  for (const bucket of USER_BUCKETS) {
    storage[bucket] = { removed: await emptyFolder(admin, bucket, userId), remaining: -1 };
  }

  // 2. Utilisateur Auth ; la cascade SQL emporte les lignes de toutes les tables.
  const alreadyDeleted = await isUserGone(admin, userId);

  // 3. Vérification : zéro ligne, zéro objet. Sinon 500 explicite (un nouvel appel reprend).
  const tables: Record<string, number> = {};
  const tablesNotPresent: string[] = [];
  for (const t of USER_TABLES) {
    const { count, error } = await admin
      .from(t.table)
      .select('*', { count: 'exact', head: true })
      .or(ownerFilter(t.columns, userId));
    if (error) {
      if (isMissingRelation(error)) {
        tablesNotPresent.push(t.table);
        continue;
      }
      throw upstream(`verification failed (${t.table})`);
    }
    tables[t.table] = count ?? 0;
  }
  for (const bucket of USER_BUCKETS) {
    storage[bucket].remaining = await countRemaining(admin, bucket, userId);
  }
  const leftovers = [
    ...Object.entries(tables)
      .filter(([, n]) => n > 0)
      .map(([t, n]) => `${t}=${n}`),
    ...USER_BUCKETS.filter((b) => storage[b].remaining > 0).map((b) => `${b} files`),
  ];
  if (leftovers.length > 0) {
    throw new ApiError(500, 'verification_failed', `data remains: ${leftovers.join(', ')}`);
  }

  return {
    status: 'deleted',
    alreadyDeleted,
    deletedAt: ctx.now().toISOString(),
    storage,
    tables,
    tablesNotPresent,
    verified: true,
  };
}

export const options: FunctionOptions = {
  name: 'delete-account',
  methods: ['POST'],
  run: (ctx) => deleteAccount(ctx),
};
