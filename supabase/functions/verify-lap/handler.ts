import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { ApiError, notFound, upstream } from '../_shared/errors.ts';
import type { FunctionContext, FunctionOptions } from '../_shared/http.ts';
import { isUuid, parseJson } from '../_shared/validate.ts';
import {
  decodeTraceFile,
  sha256Hex,
  TraceFormatError,
} from '../_shared/vendor/trace-format/index.ts';
import type { GpsFix, Track } from '../_shared/vendor/timing-core/index.ts';
import {
  ALGO_VERSION,
  type ClientLap,
  type LapVerdict,
  type Reason,
  verifyLaps,
} from './verify.ts';

export const bodySchema = z.object({ sessionId: z.string().min(1).max(64) }).strict();

/** Taille maximale d'une trace (bucket `traces` : 5 Mo). */
export const MAX_TRACE_BYTES = 5 * 1024 * 1024;
const MAX_LAPS = 1000;

/** Colonnes lues par table : vérifiées contre le schéma (`_shared/schema.test.ts`). */
export const SELECTS = {
  sessions: 'id,track_id,started_at,summary,deleted_at,trace_path,trace_sha256',
  tracks: 'public_track_id,data',
  public_tracks: 'id,track,geometry_version,status',
  laps: 'n,data',
  karts: 'kind,kart_type,rental_number,center_track_id',
  profiles: 'kart_type',
} as const;

type Row = Record<string, unknown>;

const one = async (
  q: PromiseLike<{ data: Row | null; error: { message: string } | null }>,
  what: string,
): Promise<Row | null> => {
  const { data, error } = await q;
  if (error) throw upstream(`reading ${what} failed`);
  return data;
};

function rowFor(
  v: LapVerdict,
  common: {
    publicTrackId: string;
    geometryVersion: number;
    kartType: string;
    rentalNumber: string | null;
    drivenAt: string;
    traceSha256: string;
  },
) {
  return {
    lap_n: v.lapN,
    public_track_id: common.publicTrackId,
    geometry_version: common.geometryVersion,
    status: v.status,
    reason: v.reason,
    time_ms: v.timeMs,
    client_time_ms: v.clientTimeMs,
    sector_ms: v.sectorMs,
    kart_type: common.kartType,
    rental_number: common.rentalNumber,
    driven_at: common.drivenAt,
    trace_sha256: common.traceSha256,
    algo_version: ALGO_VERSION,
  };
}

async function readTrace(
  admin: SupabaseClient,
  path: string,
  sha256: string,
): Promise<GpsFix[] | 'no_trace'> {
  const { data, error } = await admin.storage.from('traces').download(path);
  if (error || !data) return 'no_trace';
  if (data.size > MAX_TRACE_BYTES) return 'no_trace';
  const bytes = new Uint8Array(await data.arrayBuffer());
  if ((await sha256Hex(bytes)) !== sha256) {
    throw new ApiError(
      409,
      'trace_changed',
      'the stored trace does not match the registered fingerprint; sync again',
    );
  }
  try {
    return (await decodeTraceFile(bytes)).fixes as GpsFix[];
  } catch (err) {
    if (err instanceof TraceFormatError) return 'no_trace';
    throw err;
  }
}

export interface VerifyReport {
  sessionId: string;
  publicTrackId: string | null;
  geometryVersion: number | null;
  traceSha256: string | null;
  verified: number;
  rejected: number;
  /** Raison commune quand rien n'a pu être enregistré (circuit non public). */
  reason: Reason | null;
  results: {
    lapN: number;
    status: 'verified' | 'rejected';
    reason: Reason | null;
    timeMs: number | null;
    clientTimeMs: number;
  }[];
}

const summarise = (verdicts: LapVerdict[]) => ({
  verified: verdicts.filter((v) => v.status === 'verified').length,
  rejected: verdicts.filter((v) => v.status === 'rejected').length,
  results: verdicts.map(({ lapN, status, reason, timeMs, clientTimeMs }) => ({
    lapN,
    status,
    reason,
    timeMs,
    clientTimeMs,
  })),
});

export async function verifyLap(ctx: FunctionContext): Promise<VerifyReport> {
  const { userId, admin } = ctx;
  if (!isUuid(userId)) throw new ApiError(401, 'unauthorized', 'invalid subject');
  const { sessionId } = await parseJson(ctx.req, bodySchema);
  await ctx.rateLimit.hit(userId, 'verify-lap', 20, 3600);

  // Tout est relu côté serveur : le client ne fournit que l'identifiant de session.
  const session = await one(
    admin
      .from('sessions')
      .select(SELECTS.sessions)
      .eq('user_id', userId)
      .eq('id', sessionId)
      .maybeSingle(),
    'session',
  );
  if (!session || session.deleted_at) throw notFound('session not found');

  const base = { sessionId, traceSha256: (session.trace_sha256 as string | null) ?? null };
  const own =
    typeof session.track_id === 'string'
      ? await one(
          admin
            .from('tracks')
            .select(SELECTS.tracks)
            .eq('user_id', userId)
            .eq('id', session.track_id)
            .maybeSingle(),
          'track',
        )
      : null;
  const publicTrackId =
    (own?.public_track_id as string | undefined) ??
    ((own?.data as Row | undefined)?.publicTrackId as string | undefined) ??
    null;
  const publicTrack =
    publicTrackId && isUuid(publicTrackId)
      ? await one(
          admin
            .from('public_tracks')
            .select(SELECTS.public_tracks)
            .eq('id', publicTrackId)
            .in('status', ['public', 'verified'])
            .maybeSingle(),
          'public track',
        )
      : null;
  if (!publicTrack) {
    // public_track_id est NOT NULL dans lap_verifications : rien à enregistrer sans circuit public.
    return {
      ...base,
      publicTrackId: null,
      geometryVersion: null,
      verified: 0,
      rejected: 0,
      reason: 'track_not_public',
      results: [],
    };
  }

  const lapRows = await admin
    .from('laps')
    .select(SELECTS.laps)
    .eq('user_id', userId)
    .eq('session_id', sessionId)
    .order('n', { ascending: true });
  if (lapRows.error) throw upstream('reading laps failed');
  const clientLaps: ClientLap[] = ((lapRows.data ?? []) as Row[])
    .map((r) => ({ n: Number(r.n), timeMs: Number((r.data as Row | null)?.timeMs) }))
    .filter((l) => Number.isInteger(l.n) && l.n >= 1 && Number.isFinite(l.timeMs))
    .slice(0, MAX_LAPS);
  if (clientLaps.length === 0) {
    return {
      ...base,
      publicTrackId: publicTrack.id as string,
      geometryVersion: publicTrack.geometry_version as number,
      verified: 0,
      rejected: 0,
      reason: null,
      results: [],
    };
  }

  // Trace : chemin imposé `<uid>/<session>.ckt`, empreinte vérifiée avant tout calcul.
  const expectedPath = `${userId}/${sessionId}.ckt`;
  const sha = base.traceSha256;
  const trace =
    session.trace_path === expectedPath && sha
      ? await readTrace(admin, expectedPath, sha)
      : 'no_trace';

  const verdicts: LapVerdict[] =
    trace === 'no_trace'
      ? clientLaps.map((l) => ({
          lapN: l.n,
          status: 'rejected' as const,
          reason: 'no_trace' as const,
          timeMs: null,
          clientTimeMs: Math.round(l.timeMs),
          sectorMs: [],
        }))
      : verifyLaps({ fixes: trace, track: publicTrack.track as Track, clientLaps });

  // Instantanés : type de kart (kart de la session, sinon profil), numéro de kart de location.
  const kartId = ((session.summary as Row | null)?.setup as Row | undefined)?.kartId;
  const kart =
    typeof kartId === 'string'
      ? await one(
          admin
            .from('karts')
            .select(SELECTS.karts)
            .eq('user_id', userId)
            .eq('id', kartId)
            .maybeSingle(),
          'kart',
        )
      : null;
  const profile = kart?.kart_type
    ? null
    : await one(
        admin.from('profiles').select(SELECTS.profiles).eq('id', userId).maybeSingle(),
        'profile',
      );
  const rental =
    kart?.kind === 'rental' && kart.center_track_id === publicTrack.id
      ? ((kart.rental_number as string | null) ?? null)
      : null;

  const common = {
    publicTrackId: publicTrack.id as string,
    geometryVersion: publicTrack.geometry_version as number,
    kartType:
      (kart?.kart_type as string | undefined) ??
      (profile?.kart_type as string | undefined) ??
      'unknown',
    rentalNumber: rental,
    drivenAt: new Date(Number(session.started_at)).toISOString(),
    traceSha256: sha ?? '',
  };
  if (!sha) {
    // Sans empreinte, `lap_verifications.trace_sha256` (NOT NULL) ne peut pas être renseignée.
    return {
      ...base,
      publicTrackId: common.publicTrackId,
      geometryVersion: common.geometryVersion,
      ...summarise(verdicts),
      reason: 'no_trace',
    };
  }

  const { error } = await admin.rpc('record_verifications', {
    p_user: userId,
    p_session: sessionId,
    p_rows: verdicts.map((v) => rowFor(v, common)),
  });
  if (error) {
    // Erreurs métier levées par `private.record_verifications` (errcode P0001).
    if (error.message.includes('trace_changed')) {
      throw new ApiError(409, 'trace_changed', 'the trace changed during verification; retry');
    }
    if (error.message.includes('not_found')) throw notFound('session not found');
    throw upstream('recording verifications failed');
  }

  return {
    ...base,
    publicTrackId: common.publicTrackId,
    geometryVersion: common.geometryVersion,
    ...summarise(verdicts),
    reason: null,
  };
}

export const options: FunctionOptions = {
  name: 'verify-lap',
  methods: ['POST'],
  run: (ctx) => verifyLap(ctx),
};
