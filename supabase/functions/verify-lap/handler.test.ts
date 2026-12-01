import { assertEquals } from '@std/assert';
import { tooManyRequests } from '../_shared/errors.ts';
import { createHandler } from '../_shared/http.ts';
import { fakeBackend, fakeDeps, jsonRequest, USER_ID } from '../_shared/testing.ts';
import { encodeTraceFile, sha256Hex } from '../_shared/vendor/trace-format/index.ts';
import { recomputeLaps } from './verify.ts';
import { options } from './handler.ts';
import { session, track } from './fixtures.ts';

const OTHER = '22222222-2222-4222-8222-222222222222';
const PUBLIC_ID = '33333333-3333-4333-8333-333333333333';
const SESSION = '0192f1c0-0000-7000-8000-000000000001';

async function world(overrides: { kart?: Record<string, unknown>; skipTrace?: boolean } = {}) {
  const { fixes } = session();
  const file = await encodeTraceFile({ fixes, imu: [] });
  const sha = await sha256Hex(file);
  const laps = recomputeLaps(fixes, track);
  const path = `${USER_ID}/${SESSION}.ckt`;
  const backend = fakeBackend({
    tables: {
      sessions: [
        {
          user_id: USER_ID,
          id: SESSION,
          track_id: 'my-track',
          started_at: Date.UTC(2026, 10, 28, 14, 0, 0),
          summary: { setup: { kartId: 'k1' } },
          deleted_at: null,
          trace_path: overrides.skipTrace ? null : path,
          trace_sha256: overrides.skipTrace ? null : sha,
        },
        { user_id: OTHER, id: 'foreign', track_id: 'x', started_at: 1, summary: {} },
      ],
      tracks: [{ user_id: USER_ID, id: 'my-track', public_track_id: PUBLIC_ID, data: {} }],
      public_tracks: [
        {
          id: PUBLIC_ID,
          status: 'public',
          geometry_version: 3,
          track: { ...track, id: PUBLIC_ID },
        },
      ],
      laps: laps.map((l) => ({
        user_id: USER_ID,
        session_id: SESSION,
        n: l.n,
        data: { timeMs: l.timeMs },
      })),
      karts: [
        {
          user_id: USER_ID,
          id: 'k1',
          kind: 'rental',
          kart_type: 'rental',
          rental_number: '12',
          center_track_id: PUBLIC_ID,
          ...overrides.kart,
        },
      ],
      profiles: [{ id: USER_ID, kart_type: 'twoStroke' }],
    },
    blobs: { [`traces/${path}`]: file },
  });
  const deps = fakeDeps({ principal: { admin: backend.admin } });
  return { backend, deps, handle: createHandler(options, deps), laps, sha };
}

const call = (handle: (r: Request) => Promise<Response>, body: unknown = { sessionId: SESSION }) =>
  handle(jsonRequest('POST', body));

Deno.test('session honnête : tours vérifiés et enregistrés avec les instantanés', async () => {
  const { handle, backend, laps, sha, deps } = await world();
  const res = await call(handle);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals([body.verified, body.rejected, body.reason], [laps.length, 0, null]);
  assertEquals(body.publicTrackId, PUBLIC_ID);
  assertEquals(body.geometryVersion, 3);
  const rpc = backend.state.rpcCalls.filter((c) => c.fn === 'record_verifications');
  assertEquals(rpc.length, 1);
  const args = rpc[0]!.args as {
    p_user: string;
    p_session: string;
    p_rows: Record<string, unknown>[];
  };
  assertEquals([args.p_user, args.p_session], [USER_ID, SESSION]);
  assertEquals(args.p_rows.length, laps.length);
  assertEquals(args.p_rows[0], {
    lap_n: 1,
    public_track_id: PUBLIC_ID,
    geometry_version: 3,
    status: 'verified',
    reason: null,
    time_ms: 62000,
    client_time_ms: 62000,
    sector_ms: args.p_rows[0]!.sector_ms,
    kart_type: 'rental',
    rental_number: '12',
    driven_at: '2026-11-28T14:00:00.000Z',
    trace_sha256: sha,
    algo_version: 'timing-core@1.0.0',
  });
  assertEquals(deps.hits, ['verify-lap']);
});

Deno.test(
  'kart sans type : repli sur le profil ; location d un autre centre : pas de numéro',
  async () => {
    const w = await world({ kart: { kart_type: null, center_track_id: 'autre' } });
    await call(w.handle);
    const rows = (
      w.backend.state.rpcCalls.find((c) => c.fn === 'record_verifications')!.args as {
        p_rows: Record<string, unknown>[];
      }
    ).p_rows;
    assertEquals([rows[0]!.kart_type, rows[0]!.rental_number], ['twoStroke', null]);
  },
);

Deno.test('le client ne peut pas imposer un temps : un tour falsifié est rejeté', async () => {
  const w = await world();
  w.backend.tables.laps![1]!.data = { timeMs: 55_000 };
  const body = await (await call(w.handle)).json();
  const lap2 = body.results.find((r: { lapN: number }) => r.lapN === 2);
  assertEquals(
    [lap2.status, lap2.reason, lap2.timeMs, lap2.clientTimeMs],
    ['rejected', 'mismatch', 62000, 55000],
  );
  assertEquals(body.rejected, 1);
});

Deno.test('circuit non public : rien n est enregistré', async () => {
  const w = await world();
  w.backend.tables.public_tracks![0]!.status = 'hidden';
  const body = await (await call(w.handle)).json();
  assertEquals([body.reason, body.results, body.publicTrackId], ['track_not_public', [], null]);
  assertEquals(
    w.backend.state.rpcCalls.filter((c) => c.fn === 'record_verifications'),
    [],
  );
});

Deno.test('session sans trace : tours rejetés no_trace', async () => {
  const w = await world({ skipTrace: true });
  const body = await (await call(w.handle)).json();
  assertEquals(body.reason, 'no_trace');
  assertEquals(body.verified, 0);
  assertEquals(
    body.results.every((r: { reason: string }) => r.reason === 'no_trace'),
    true,
  );
});

Deno.test('trace dont l empreinte a changé : 409, rien n est enregistré', async () => {
  const w = await world();
  w.backend.tables.sessions![0]!.trace_sha256 = 'f'.repeat(64);
  const res = await call(w.handle);
  assertEquals(res.status, 409);
  assertEquals((await res.json()).error.code, 'trace_changed');
  assertEquals(w.backend.state.rpcCalls.length, 0);
});

Deno.test('chemin de trace qui n est pas <uid>/<session>.ckt : traité comme absent', async () => {
  const w = await world();
  w.backend.tables.sessions![0]!.trace_path = `${OTHER}/${SESSION}.ckt`;
  const body = await (await call(w.handle)).json();
  assertEquals(body.verified, 0);
  assertEquals(
    body.results.every((r: { reason: string }) => r.reason === 'no_trace'),
    true,
  );
  assertEquals(
    w.backend.state.calls.filter((c) => c.startsWith('download')),
    [],
  );
});

Deno.test('trace illisible (pas du gzip) : no_trace', async () => {
  const w = await world();
  const path = `traces/${USER_ID}/${SESSION}.ckt`;
  const junk = new TextEncoder().encode('pas une trace');
  w.backend.tables.sessions![0]!.trace_sha256 = await sha256Hex(junk);
  const backend = fakeBackend({ tables: w.backend.tables, blobs: { [path]: junk } });
  const deps = fakeDeps({ principal: { admin: backend.admin } });
  const body = await (await call(createHandler(options, deps))).json();
  assertEquals(
    body.results.every((r: { reason: string }) => r.reason === 'no_trace'),
    true,
  );
});

Deno.test('session inconnue, supprimée ou d un autre utilisateur : 404', async () => {
  const w = await world();
  assertEquals((await call(w.handle, { sessionId: 'inconnue' })).status, 404);
  assertEquals((await call(w.handle, { sessionId: 'foreign' })).status, 404);
  w.backend.tables.sessions![0]!.deleted_at = 123;
  assertEquals((await call(w.handle)).status, 404);
});

Deno.test('corps invalide : 400 ; limite de débit : 429', async () => {
  const w = await world();
  assertEquals((await call(w.handle, {})).status, 400);
  assertEquals((await call(w.handle, { sessionId: SESSION, laps: [1] })).status, 400);
  const limited = createHandler(
    options,
    fakeDeps({
      principal: { admin: w.backend.admin },
      rateLimiter: () => ({ hit: () => Promise.reject(tooManyRequests(3600)) }),
    }),
  );
  assertEquals((await call(limited)).status, 429);
});

Deno.test('erreur de la base à l enregistrement : 502', async () => {
  const { fixes } = session();
  const file = await encodeTraceFile({ fixes, imu: [] });
  const w = await world();
  const backend = fakeBackend({
    tables: w.backend.tables,
    blobs: { [`traces/${USER_ID}/${SESSION}.ckt`]: file },
    rpcError: 'db down',
  });
  w.backend.tables.sessions![0]!.trace_sha256 = await sha256Hex(file);
  const res = await call(createHandler(options, fakeDeps({ principal: { admin: backend.admin } })));
  assertEquals(res.status, 502);
});

Deno.test('erreurs métier de la base : trace_changed → 409, not_found → 404', async () => {
  for (const [message, status] of [
    ['trace_changed', 409],
    ['not_found', 404],
  ] as const) {
    const { fixes } = session();
    const file = await encodeTraceFile({ fixes, imu: [] });
    const w = await world();
    const backend = fakeBackend({
      tables: w.backend.tables,
      blobs: { [`traces/${USER_ID}/${SESSION}.ckt`]: file },
      rpcError: message,
    });
    w.backend.tables.sessions![0]!.trace_sha256 = await sha256Hex(file);
    const res = await call(
      createHandler(options, fakeDeps({ principal: { admin: backend.admin } })),
    );
    assertEquals(res.status, status);
  }
});
