import { assertEquals, assertStringIncludes } from '@std/assert';
import { errorBody, tooManyRequests, unauthorized } from '../_shared/errors.ts';
import { createHandler } from '../_shared/http.ts';
import { fakeBackend, fakeDeps, jsonRequest, USER_ID } from '../_shared/testing.ts';
import { options } from './handler.ts';

const OTHER = '22222222-2222-4222-8222-222222222222';

function setup(backend = fakeBackend(), principal = {}) {
  const deps = fakeDeps({ principal: { admin: backend.admin, ...principal } });
  return { backend, deps, handle: createHandler(options, deps) };
}

const seed = () =>
  fakeBackend({
    tables: {
      profiles: [{ id: USER_ID }, { id: OTHER }],
      sessions: [
        { user_id: USER_ID, id: 's1' },
        { user_id: USER_ID, id: 's2' },
        { user_id: OTHER, id: 's3' },
      ],
      friendships: [{ user_low: USER_ID, user_high: OTHER }],
    },
    files: {
      traces: [`${USER_ID}/s1.ckt`, `${USER_ID}/s2.ckt`, `${OTHER}/s3.ckt`],
      avatars: [`${USER_ID}/a.webp`],
    },
  });

Deno.test('supprime fichiers puis utilisateur, vérifie, ne touche pas aux autres', async () => {
  const { backend, handle, deps } = setup(seed());
  const res = await handle(jsonRequest('POST', { confirm: true }));
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.status, 'deleted');
  assertEquals(body.alreadyDeleted, false);
  assertEquals(body.verified, true);
  assertEquals(body.storage.traces, { removed: 2, remaining: 0 });
  assertEquals(body.storage.avatars, { removed: 1, remaining: 0 });
  assertEquals(body.tables.sessions, 0);
  assertEquals(body.tables.friendships, 0);
  assertEquals(body.deletedAt, '2026-12-01T12:00:00.000Z');
  // les données d'un autre utilisateur sont intactes
  assertEquals(backend.files.traces, [`${OTHER}/s3.ckt`]);
  assertEquals(backend.tables.sessions, [{ user_id: OTHER, id: 's3' }]);
  assertEquals(backend.tables.profiles, [{ id: OTHER }]);
  assertEquals(deps.hits, ['delete-account']);
  // ordre : fichiers avant l'utilisateur
  const calls = backend.state.calls;
  assertEquals(calls.indexOf(`deleteUser:${USER_ID}`) > calls.lastIndexOf('remove:traces'), true);
});

Deno.test('idempotente : deuxième appel = succès avec alreadyDeleted', async () => {
  const { handle, backend } = setup(seed());
  await handle(jsonRequest('POST', { confirm: true }));
  const res = await handle(jsonRequest('POST', { confirm: true }));
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.alreadyDeleted, true);
  assertEquals(body.storage.traces, { removed: 0, remaining: 0 });
  assertEquals(backend.state.userExists, false);
});

Deno.test('refuse sans confirm:true, avec champ en trop ou corps invalide', async () => {
  const { handle, backend } = setup(seed());
  for (const body of [{}, { confirm: false }, { confirm: 'true' }, { confirm: true, x: 1 }]) {
    const res = await handle(jsonRequest('POST', body));
    assertEquals(res.status, 400);
    assertEquals((await res.json()).error.code, 'invalid_input');
  }
  assertEquals(backend.state.userExists, true);
  assertEquals(backend.files.traces?.length, 3);
});

Deno.test('GET refusé ; non authentifié : 401 avant toute action', async () => {
  const { handle } = setup();
  assertEquals((await handle(jsonRequest('GET'))).status, 405);
  const backend = fakeBackend();
  const deps = fakeDeps({ authenticate: () => Promise.reject(unauthorized()) });
  const res = await createHandler(options, deps)(jsonRequest('POST', { confirm: true }));
  assertEquals(res.status, 401);
  assertEquals(backend.state.calls, []);
});

Deno.test('sujet qui n est pas un UUID : 401, rien n est supprimé', async () => {
  const backend = seed();
  const { handle } = setup(backend, { userId: '../other' });
  const res = await handle(jsonRequest('POST', { confirm: true }));
  assertEquals(res.status, 401);
  assertEquals(backend.files.traces?.length, 3);
});

Deno.test('tables absentes : signalées, pas bloquantes', async () => {
  const backend = fakeBackend({
    missingTables: ['setup_presets', 'live_sessions'],
    tables: { profiles: [{ id: USER_ID }] },
  });
  const res = await setup(backend).handle(jsonRequest('POST', { confirm: true }));
  assertEquals(res.status, 200);
  assertEquals((await res.json()).tablesNotPresent, ['setup_presets', 'live_sessions']);
});

Deno.test('reste de données après suppression : 500 verification_failed', async () => {
  const backend = seed();
  // une ligne qui survit à la cascade (ex. table sans FK) : sa colonne n'est pas l'uid brut
  const original = backend.admin.auth.admin.deleteUser;
  backend.admin.auth.admin.deleteUser = async (id: string) => {
    const out = await original(id);
    backend.tables.sessions?.push({ user_id: USER_ID, id: 'ghost' });
    return out;
  };
  const res = await setup(backend).handle(jsonRequest('POST', { confirm: true }));
  assertEquals(res.status, 500);
  const body = await res.json();
  assertEquals(body.error.code, 'verification_failed');
  assertStringIncludes(body.error.message, 'sessions=1');
});

Deno.test(
  'échecs Storage / Auth : 502, utilisateur conservé quand les fichiers échouent',
  async () => {
    for (const failure of ['list:traces', 'remove:traces']) {
      const backend = fakeBackend({ files: { traces: [`${USER_ID}/a.ckt`] }, failures: [failure] });
      const res = await setup(backend).handle(jsonRequest('POST', { confirm: true }));
      assertEquals(res.status, 502);
      assertEquals(backend.state.userExists, true);
    }
    const authFail = fakeBackend({ failures: ['deleteUser'] });
    const res = await setup(authFail).handle(jsonRequest('POST', { confirm: true }));
    assertEquals(res.status, 502);
    assertEquals(await res.json(), errorBody('upstream_error', 'auth deletion failed'));
  },
);

Deno.test('vérification : une erreur autre que table absente est une erreur', async () => {
  const backend = fakeBackend({ failures: ['select:sessions'] });
  const res = await setup(backend).handle(jsonRequest('POST', { confirm: true }));
  assertEquals(res.status, 502);
});

Deno.test('plus de 100 fichiers : supprimés par pages', async () => {
  const many = Array.from({ length: 230 }, (_, i) => `${USER_ID}/s${i}.ckt`);
  const backend = fakeBackend({ files: { traces: many } });
  const res = await setup(backend).handle(jsonRequest('POST', { confirm: true }));
  assertEquals((await res.json()).storage.traces.removed, 230);
  assertEquals(backend.files.traces, []);
});

Deno.test('limite de débit : 429 + Retry-After, rien n est supprimé', async () => {
  const backend = seed();
  const deps = fakeDeps({
    principal: { admin: backend.admin },
    rateLimiter: () => ({ hit: () => Promise.reject(tooManyRequests(3600)) }),
  });
  const res = await createHandler(options, deps)(jsonRequest('POST', { confirm: true }));
  assertEquals(res.status, 429);
  assertEquals(res.headers.get('retry-after'), '3600');
  assertEquals(backend.state.userExists, true);
  assertEquals(backend.files.traces?.length, 3);
});

Deno.test('A12 : la vérification contrôle aussi public_tracks.created_by', async () => {
  const backend = fakeBackend({
    tables: { public_tracks: [{ id: 'p1', created_by: USER_ID }] },
  });
  const body = await (await setup(backend).handle(jsonRequest('POST', { confirm: true }))).json();
  assertEquals(body.tables.public_tracks, 0);
});
