import { assertEquals, assertStringIncludes } from '@std/assert';
import { createHandler } from '../_shared/http.ts';
import { tooManyRequests } from '../_shared/errors.ts';
import { fakeBackend, fakeDeps, jsonRequest, USER_ID } from '../_shared/testing.ts';
import { options } from './handler.ts';

const OTHER = '22222222-2222-4222-8222-222222222222';

const seed = () =>
  fakeBackend({
    tables: {
      profiles: [
        { id: USER_ID, first_name: 'Léa' },
        { id: OTHER, first_name: 'Autre' },
      ],
      karts: [
        { user_id: USER_ID, id: 'k1', data: { name: 'Mon kart' } },
        { user_id: OTHER, id: 'k9', data: { name: 'Pas à moi' } },
      ],
      sessions: [
        {
          user_id: USER_ID,
          id: 's1',
          trace_path: `${USER_ID}/s1.ckt`,
          trace_bytes: 1234,
          trace_sha256: 'a'.repeat(64),
        },
        { user_id: USER_ID, id: 's2', trace_path: null, fixes_gz: 'H4sI-legacy', imu_gz: null },
        { user_id: USER_ID, id: 's3', trace_path: null, deleted_at: 5, fixes_gz: null },
        { user_id: OTHER, id: 's9', trace_path: `${OTHER}/s9.ckt` },
      ],
      friendships: [{ user_low: USER_ID, user_high: OTHER }],
    },
  });

function setup(backend = seed(), extra = {}) {
  const deps = fakeDeps({ principal: { admin: backend.admin }, ...extra });
  return { backend, deps, handle: createHandler(options, deps) };
}

Deno.test('exporte toutes les tables de l utilisateur, rien des autres', async () => {
  const { handle, deps } = setup();
  const res = await handle(jsonRequest('POST', {}));
  assertEquals(res.status, 200);
  assertStringIncludes(
    res.headers.get('content-disposition') ?? '',
    'chrono-karting-export-2026-12-01.json',
  );
  const body = await res.json();
  assertEquals(body.format, 'chrono-karting-export');
  assertEquals(body.account, {
    id: USER_ID,
    email: 'pilote@example.com',
    createdAt: '2026-01-02T03:04:05Z',
    lastSignInAt: '2026-11-30T10:00:00Z',
    providers: ['google'],
    phone: null,
    emailConfirmedAt: '2026-01-02T03:05:00Z',
    identities: [
      {
        provider: 'google',
        createdAt: '2026-01-02T03:04:05Z',
        lastSignInAt: '2026-11-30T10:00:00Z',
        profile: { email: 'pilote@example.com', email_verified: true, full_name: 'Léa Pilote' },
      },
    ],
    userMetadata: {
      full_name: 'Léa Pilote',
      avatar_url: 'https://lh3.example/a.png',
      locale: 'fr',
    },
  });
  assertEquals(JSON.stringify(body).includes('SECRET'), false, 'aucun jeton dans l export');
  assertEquals(body.tables.profiles.rows, [{ id: USER_ID, first_name: 'Léa' }]);
  assertEquals(body.tables.karts.count, 1);
  assertEquals(body.tables.sessions.count, 3);
  assertEquals(body.tables.friendships.count, 1);
  assertEquals(JSON.stringify(body).includes('Pas à moi'), false);
  assertEquals(JSON.stringify(body).includes(OTHER + '/s9'), false);
  assertEquals(deps.hits, ['export-data']);
});

Deno.test('liens signés : seulement les traces de l utilisateur, durée courte', async () => {
  const { handle } = setup();
  const body = await (await handle(jsonRequest('POST', {}))).json();
  assertEquals(body.traces.links.length, 1);
  const link = body.traces.links[0];
  assertEquals(link.sessionId, 's1');
  assertEquals(link.bytes, 1234);
  assertEquals(link.sha256, 'a'.repeat(64));
  assertStringIncludes(link.url, `/traces/${USER_ID}/s1.ckt?ttl=900`);
  assertEquals(link.expiresAt, '2026-12-01T12:15:00.000Z');
});

Deno.test('un trace_path hors du dossier de l utilisateur n est jamais signé', async () => {
  const backend = fakeBackend({
    tables: {
      sessions: [{ user_id: USER_ID, id: 'evil', trace_path: `${OTHER}/s9.ckt` }],
    },
  });
  const body = await (await setup(backend).handle(jsonRequest('POST', {}))).json();
  assertEquals(body.traces.links, []);
});

Deno.test('traceLinks:false : pas de lien', async () => {
  const body = await (await setup().handle(jsonRequest('POST', { traceLinks: false }))).json();
  assertEquals(body.traces.links, []);
});

Deno.test(
  'blobs v1 : inclus pour les sessions sans trace, pas les tombes ni les tracées',
  async () => {
    const body = await (await setup().handle(jsonRequest('POST', {}))).json();
    assertEquals(body.legacyTraces.included, [
      { sessionId: 's2', fixes_gz: 'H4sI-legacy', imu_gz: null },
    ]);
    assertEquals(body.legacyTraces.omittedSessionIds, []);
  },
);

Deno.test('pagination : plus de 1000 lignes exportées sans trou', async () => {
  const many = Array.from({ length: 2345 }, (_, i) => ({
    user_id: USER_ID,
    id: `k${String(i).padStart(5, '0')}`,
    data: {},
  }));
  const backend = fakeBackend({ tables: { karts: many } });
  const body = await (await setup(backend).handle(jsonRequest('POST', {}))).json();
  assertEquals(body.tables.karts.count, 2345);
  assertEquals(new Set(body.tables.karts.rows.map((r: { id: string }) => r.id)).size, 2345);
});

Deno.test('tables absentes signalées ; erreur de lecture = 502', async () => {
  const missing = fakeBackend({ missingTables: ['setup_presets'], tables: {} });
  const body = await (await setup(missing).handle(jsonRequest('POST', {}))).json();
  assertEquals(body.tablesNotPresent, ['setup_presets']);
  assertEquals(body.tables.setup_presets, undefined);
  const broken = fakeBackend({ failures: ['select:karts'] });
  assertEquals((await setup(broken).handle(jsonRequest('POST', {}))).status, 502);
});

Deno.test('compte inexistant : 404', async () => {
  const backend = fakeBackend({ userExists: false });
  assertEquals((await setup(backend).handle(jsonRequest('POST', {}))).status, 404);
});

Deno.test('corps invalide : 400 ; limite de débit : 429', async () => {
  const { handle } = setup();
  assertEquals((await handle(jsonRequest('POST', { traceLinks: 'oui' }))).status, 400);
  assertEquals((await handle(jsonRequest('POST', { autre: 1 }))).status, 400);
  const limited = setup(seed(), {
    rateLimiter: () => ({ hit: () => Promise.reject(tooManyRequests(3600)) }),
  });
  const res = await limited.handle(jsonRequest('POST', {}));
  assertEquals(res.status, 429);
  assertEquals(res.headers.get('retry-after'), '3600');
});

Deno.test('sujet non UUID : 401', async () => {
  const backend = seed();
  const deps = fakeDeps({ principal: { admin: backend.admin, userId: 'x' } });
  assertEquals((await createHandler(options, deps)(jsonRequest('POST', {}))).status, 401);
});

Deno.test('S11 : un blocage posé par l autre personne n apparaît pas dans mon export', async () => {
  const THIRD = '33333333-3333-4333-8333-333333333333';
  const backend = fakeBackend({
    tables: {
      friendships: [
        { user_low: USER_ID, user_high: OTHER, status: 'accepted', blocked_by: null },
        { user_low: USER_ID, user_high: THIRD, status: 'blocked', blocked_by: THIRD },
        {
          user_low: USER_ID,
          user_high: '44444444-4444-4444-8444-444444444444',
          status: 'blocked',
          blocked_by: USER_ID,
        },
      ],
    },
  });
  const body = await (await setup(backend).handle(jsonRequest('POST', {}))).json();
  const rows = body.tables.friendships.rows as { status: string; blocked_by: string | null }[];
  assertEquals(rows.length, 2);
  assertEquals(
    rows.some((r) => r.blocked_by === THIRD),
    false,
  );
});

Deno.test(
  'A12 : circuits publics publiés par l utilisateur exportés, pas ceux des autres',
  async () => {
    const backend = fakeBackend({
      tables: {
        public_tracks: [
          {
            id: 'p1',
            name: 'Mon circuit',
            created_by: USER_ID,
            status: 'public',
            track: { id: 'p1' },
          },
          { id: 'p2', name: 'Circuit d un autre', created_by: OTHER, status: 'public', track: {} },
          { id: 'p3', name: 'Sans auteur', created_by: null, status: 'public', track: {} },
        ],
      },
    });
    const body = await (await setup(backend).handle(jsonRequest('POST', {}))).json();
    assertEquals(body.tables.public_tracks.count, 1);
    assertEquals(body.tables.public_tracks.rows[0].id, 'p1');
    assertEquals(JSON.stringify(body).includes('Circuit d un autre'), false);
  },
);
