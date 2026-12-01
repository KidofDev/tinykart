import { assertEquals } from '@std/assert';
import { ApiError, unauthorized } from '../_shared/errors.ts';
import { createServiceHandler } from '../_shared/http.ts';
import { fakeBackend, jsonRequest, USER_ID } from '../_shared/testing.ts';
import { options } from './handler.ts';

const OTHER = '22222222-2222-4222-8222-222222222222';
const S1 = `${USER_ID}/0192f1c0-0000-7000-8000-000000000001.ckt`;
const S2 = `${USER_ID}/0192f1c0-0000-7000-8000-000000000002.ckt`;
const AVATAR = `${OTHER}/0192f1c0-0000-7000-8000-000000000009.webp`;

function setup(
  queue: { id: number; bucket: string; path: string }[],
  extra: Parameters<typeof fakeBackend>[0] = {},
) {
  const acks: Record<string, unknown>[] = [];
  const backend = fakeBackend({
    files: { traces: [S1, S2, `${OTHER}/keep.ckt`], avatars: [AVATAR] },
    rpc: {
      gc_claim_deletions: () => ({ data: queue }),
      gc_ack_deletions: (args) => {
        acks.push(args);
        return { data: null };
      },
      gc_enqueue_orphans: () => ({ data: 3 }),
    },
    ...extra,
  });
  const handle = createServiceHandler(options, {
    authenticate: () => Promise.resolve({ admin: backend.admin }),
    log: () => {},
  });
  return { backend, acks, handle };
}

Deno.test('vide la file par l API Storage et acquitte les succès', async () => {
  const { backend, acks, handle } = setup([
    { id: 1, bucket: 'traces', path: S1 },
    { id: 2, bucket: 'traces', path: S2 },
    { id: 3, bucket: 'avatars', path: AVATAR },
  ]);
  const res = await handle(jsonRequest('POST', {}));
  assertEquals(await res.json(), { mode: 'queue', claimed: 3, removed: 3, failed: 0 });
  assertEquals(backend.files.traces, [`${OTHER}/keep.ckt`]);
  assertEquals(backend.files.avatars, []);
  assertEquals(acks, [{ p_ok: [1, 2, 3], p_failed: [] }]);
  assertEquals(backend.state.rpcCalls[0], { fn: 'gc_claim_deletions', args: { p_limit: 200 } });
});

Deno.test('file vide : rien à faire, pas d acquittement', async () => {
  const { acks, handle } = setup([]);
  const body = await (await handle(jsonRequest('POST', {}))).json();
  assertEquals(body, { mode: 'queue', claimed: 0, removed: 0, failed: 0 });
  assertEquals(acks, []);
});

Deno.test('chemins ou buckets invalides : jamais supprimés, signalés en échec', async () => {
  const { backend, acks, handle } = setup([
    { id: 1, bucket: 'traces', path: '../etc/passwd' },
    { id: 2, bucket: 'traces', path: `${USER_ID}/../${OTHER}/keep.ckt` },
    { id: 3, bucket: 'secrets', path: S1 },
    { id: 4, bucket: 'traces', path: USER_ID },
    { id: 6, bucket: 'traces', path: `${USER_ID}/.hidden` },
    { id: 8, bucket: 'traces', path: '------------------------------------/x.ckt' },
    { id: 5, bucket: 'traces', path: S1 },
  ]);
  const body = await (await handle(jsonRequest('POST', {}))).json();
  assertEquals([body.claimed, body.removed, body.failed], [7, 1, 6]);
  assertEquals(backend.files.traces, [S2, `${OTHER}/keep.ckt`]);
  assertEquals((acks[0]!.p_ok as number[]).length, 1);
  assertEquals(
    (acks[0]!.p_failed as { id: number }[]).map((f) => f.id),
    [1, 2, 3, 4, 6, 8],
  );
});

Deno.test('échec Storage : la ligne est renvoyée en échec (nouvel essai plus tard)', async () => {
  const { acks, handle } = setup([{ id: 7, bucket: 'traces', path: S1 }], {
    failures: ['remove:traces'],
  });
  const body = await (await handle(jsonRequest('POST', {}))).json();
  assertEquals([body.removed, body.failed], [0, 1]);
  assertEquals(acks[0], { p_ok: [], p_failed: [{ id: 7, error: 'boom' }] });
});

Deno.test('mode orphans : la base met en file puis la file est traitée', async () => {
  const { backend, handle } = setup([{ id: 1, bucket: 'traces', path: S1 }]);
  const body = await (await handle(jsonRequest('POST', { mode: 'orphans', limit: 50 }))).json();
  assertEquals(body, { mode: 'orphans', claimed: 1, removed: 1, failed: 0, enqueued: 3 });
  assertEquals(
    backend.state.rpcCalls.map((c) => c.fn),
    ['gc_enqueue_orphans', 'gc_claim_deletions', 'gc_ack_deletions'],
  );
  assertEquals(backend.state.rpcCalls[1]!.args, { p_limit: 50 });
});

Deno.test('corps invalide : 400 ; mauvaise méthode : 405 ; non autorisé : 401', async () => {
  const { handle } = setup([]);
  for (const body of [{ mode: 'tout' }, { limit: 0 }, { limit: 501 }, { extra: 1 }]) {
    assertEquals((await handle(jsonRequest('POST', body))).status, 400);
  }
  assertEquals((await handle(jsonRequest('GET'))).status, 405);
  const denied = createServiceHandler(options, {
    authenticate: () => Promise.reject(unauthorized()),
    log: () => {},
  });
  assertEquals((await denied(jsonRequest('POST', {}))).status, 401);
});

Deno.test('erreur de la base : 502, sans fuite de détail', async () => {
  const broken = fakeBackend({
    rpc: {
      gc_claim_deletions: () => ({ data: null, error: { message: 'relation x does not exist' } }),
    },
  });
  const handle = createServiceHandler(options, {
    authenticate: () => Promise.resolve({ admin: broken.admin }),
    log: () => {},
  });
  const res = await handle(jsonRequest('POST', {}));
  assertEquals(res.status, 502);
  assertEquals((await res.json()).error.message, 'claiming deletions failed');
  assertEquals(new ApiError(502, 'x', 'y').status, 502);
});
