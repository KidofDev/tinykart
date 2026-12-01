import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  isMissingRelation,
  ownerFilter,
  USER_TABLES,
  type UserTable,
} from '../_shared/account-data.ts';
import { ApiError, upstream } from '../_shared/errors.ts';
import type { FunctionContext, FunctionOptions } from '../_shared/http.ts';
import { isUuid, parseJson } from '../_shared/validate.ts';

export const bodySchema = z.object({ traceLinks: z.boolean().default(true) }).strict();

export const PAGE = 1000;
/** Garde-fou mémoire : au-delà, l'export est refusé plutôt que de saturer l'Edge Function. */
export const MAX_ROWS_PER_TABLE = 100_000;
/** Durée de validité des liens de téléchargement des traces. */
export const LINK_TTL_SECONDS = 900;
/** Budget de blobs v1 (`fixes_gz`/`imu_gz`) embarqués dans le JSON, en caractères. */
export const LEGACY_BUDGET_CHARS = 40_000_000;

/** Colonnes de `sessions` exportées (les blobs v1 sont traités à part : ils peuvent peser 20 Mo). */
export const SESSION_COLUMNS = [
  'user_id',
  'id',
  'track_id',
  'started_at',
  'summary',
  'updated_at',
  'deleted_at',
  'created_at',
  'device_id',
  'gps_rate_hz',
  'gps_quality',
  'gps_hacc_median_m',
  'trace_path',
  'trace_format',
  'trace_bytes',
  'trace_sha256',
  'trace_fix_count',
  'trace_imu_count',
  'trace_uploaded_at',
].join(',');

type Row = Record<string, unknown>;

async function readTable(admin: SupabaseClient, t: UserTable, userId: string) {
  const rows: Row[] = [];
  for (let from = 0; from < MAX_ROWS_PER_TABLE; from += PAGE) {
    let q = admin
      .from(t.table)
      .select(t.table === 'sessions' ? SESSION_COLUMNS : (t.select ?? '*'))
      .or(ownerFilter(t.columns, userId));
    if (t.exportFilter) q = q.or(t.exportFilter(userId));
    for (const col of t.orderBy) q = q.order(col, { ascending: true });
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) {
      if (isMissingRelation(error)) return null;
      throw upstream(`export failed (${t.table})`);
    }
    const page = (data ?? []) as unknown as Row[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
  throw new ApiError(413, 'export_too_large', `${t.table} has too many rows to export in one call`);
}

export interface TraceLink {
  sessionId: string;
  path: string;
  bytes: number | null;
  sha256: string | null;
  url: string;
  expiresAt: string;
}

/** Liens signés vers les traces de l'utilisateur (jamais d'un autre dossier). */
async function traceLinks(admin: SupabaseClient, sessions: Row[], userId: string, now: Date) {
  const mine = sessions.filter(
    (s) => typeof s.trace_path === 'string' && (s.trace_path as string).startsWith(`${userId}/`),
  );
  const links: TraceLink[] = [];
  for (let i = 0; i < mine.length; i += PAGE) {
    const chunk = mine.slice(i, i + PAGE);
    const { data, error } = await admin.storage.from('traces').createSignedUrls(
      chunk.map((s) => s.trace_path as string),
      LINK_TTL_SECONDS,
    );
    if (error) throw upstream('signing trace links failed');
    const expiresAt = new Date(now.getTime() + LINK_TTL_SECONDS * 1000).toISOString();
    for (const item of data ?? []) {
      const session = chunk.find((s) => s.trace_path === item.path);
      if (!session || !item.signedUrl) continue;
      links.push({
        sessionId: String(session.id),
        path: item.path as string,
        bytes: (session.trace_bytes as number | null) ?? null,
        sha256: (session.trace_sha256 as string | null) ?? null,
        url: item.signedUrl,
        expiresAt,
      });
    }
  }
  return links;
}

/** Blobs v1 des sessions sans trace v2, un par un, dans la limite d'un budget. */
async function legacyBlobs(admin: SupabaseClient, sessions: Row[], userId: string) {
  const included: { sessionId: string; fixes_gz: string | null; imu_gz: string | null }[] = [];
  const omitted: string[] = [];
  let used = 0;
  for (const s of sessions) {
    if (s.trace_path || s.deleted_at) continue;
    const { data, error } = await admin
      .from('sessions')
      .select('fixes_gz,imu_gz')
      .eq('user_id', userId)
      .eq('id', s.id as string)
      .maybeSingle();
    if (error) throw upstream('export failed (legacy traces)');
    const fixes = (data?.fixes_gz as string | null) ?? null;
    const imu = (data?.imu_gz as string | null) ?? null;
    if (!fixes && !imu) continue;
    const size = (fixes?.length ?? 0) + (imu?.length ?? 0);
    if (used + size > LEGACY_BUDGET_CHARS) {
      omitted.push(String(s.id));
      continue;
    }
    used += size;
    included.push({ sessionId: String(s.id), fixes_gz: fixes, imu_gz: imu });
  }
  return { included, omitted };
}

/** Clés d'`identity_data` exportées : identité affichable, jamais de jeton. */
const IDENTITY_KEYS = [
  'email',
  'email_verified',
  'name',
  'full_name',
  'given_name',
  'family_name',
  'avatar_url',
  'picture',
  'preferred_username',
  'locale',
  'phone_verified',
];
const SECRET_KEY_RE = /token|secret|password|passwd|credential|api[_-]?key/i;

interface AuthIdentity {
  provider?: string;
  created_at?: string;
  last_sign_in_at?: string;
  identity_data?: Record<string, unknown>;
}

/** Comptes liés (Google, Apple, e-mail…) : fournisseur, dates et profil affichable, sans jeton ni id interne. */
export function exportIdentities(identities: AuthIdentity[] | null | undefined) {
  return (identities ?? []).map((i) => ({
    provider: i.provider ?? null,
    createdAt: i.created_at ?? null,
    lastSignInAt: i.last_sign_in_at ?? null,
    profile: Object.fromEntries(
      IDENTITY_KEYS.filter((k) => i.identity_data && k in i.identity_data).map((k) => [
        k,
        i.identity_data![k],
      ]),
    ),
  }));
}

/** `user_metadata` (nom, photo, locale…) sans clé qui ressemble à un secret. */
export function exportUserMetadata(meta: Record<string, unknown> | null | undefined) {
  return Object.fromEntries(Object.entries(meta ?? {}).filter(([k]) => !SECRET_KEY_RE.test(k)));
}

export async function exportData(ctx: FunctionContext) {
  const { userId, admin } = ctx;
  if (!isUuid(userId)) throw new ApiError(401, 'unauthorized', 'invalid subject');
  const { traceLinks: withLinks } = await parseJson(ctx.req, bodySchema);
  await ctx.rateLimit.hit(userId, 'export-data', 3, 3600);

  const account = await admin.auth.admin.getUserById(userId);
  if (account.error || !account.data?.user)
    throw new ApiError(404, 'not_found', 'account not found');
  const u = account.data.user;

  const tables: Record<string, { count: number; rows: Row[] }> = {};
  const tablesNotPresent: string[] = [];
  for (const t of USER_TABLES) {
    const rows = await readTable(admin, t, userId);
    if (rows === null) tablesNotPresent.push(t.table);
    else tables[t.table] = { count: rows.length, rows };
  }

  const sessions = tables.sessions?.rows ?? [];
  const links = withLinks ? await traceLinks(admin, sessions, userId, ctx.now()) : [];
  const legacy = await legacyBlobs(admin, sessions, userId);

  const body = {
    format: 'chrono-karting-export',
    version: 1,
    exportedAt: ctx.now().toISOString(),
    account: {
      id: userId,
      email: u.email ?? null,
      createdAt: u.created_at ?? null,
      lastSignInAt: u.last_sign_in_at ?? null,
      providers: (u.app_metadata?.providers as string[] | undefined) ?? [],
      phone: u.phone || null,
      emailConfirmedAt: u.email_confirmed_at ?? null,
      identities: exportIdentities(u.identities as AuthIdentity[] | undefined),
      userMetadata: exportUserMetadata(u.user_metadata),
    },
    tables,
    tablesNotPresent,
    traces: {
      format: 'CKT1 (gzip) — voir docs/backend/ARCHITECTURE.md §7.2',
      linkTtlSeconds: LINK_TTL_SECONDS,
      links,
    },
    legacyTraces: { included: legacy.included, omittedSessionIds: legacy.omitted },
  };
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="chrono-karting-export-${ctx.now().toISOString().slice(0, 10)}.json"`,
    },
  });
}

export const options: FunctionOptions = {
  name: 'export-data',
  methods: ['POST'],
  run: (ctx) => exportData(ctx),
};
