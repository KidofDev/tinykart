import { assert, assertEquals, assertRejects } from '@std/assert';
import { z } from 'zod';
import { ApiError, errorBody, tooManyRequests } from './errors.ts';
import { corsHeaders, createHandler, parseAllowedOrigins } from './http.ts';
import { createRateLimiter } from './rate-limit.ts';
import { fakeDeps, jsonRequest, USER_ID } from './testing.ts';
import { isUuid, MAX_JSON_BYTES, parseJson } from './validate.ts';

Deno.test('erreurs : forme JSON homogène et codes', async () => {
  const res = await createHandler(
    {
      name: 't',
      methods: ['POST'],
      run: () => Promise.reject(new ApiError(409, 'conflict', 'x')),
    },
    fakeDeps(),
  )(jsonRequest('POST', {}));
  assertEquals(res.status, 409);
  assertEquals(await res.json(), errorBody('conflict', 'x'));
  assertEquals(res.headers.get('cache-control'), 'no-store');
});

Deno.test('erreur inattendue : 500 sans détail, journalisée', async () => {
  const logged: unknown[] = [];
  const deps = {
    ...fakeDeps(),
    log: (_m: string, e: unknown) => logged.push(e),
  };
  const res = await createHandler(
    {
      name: 't',
      methods: ['GET'],
      run: () => Promise.reject(new Error('secret db detail')),
    },
    deps,
  )(jsonRequest('GET'));
  assertEquals(res.status, 500);
  assertEquals(await res.json(), errorBody('internal', 'internal error'));
  assertEquals(logged.length, 1);
});

Deno.test('méthode non permise : 405 + Allow ; OPTIONS : 204 sans authentification', async () => {
  let authCalls = 0;
  const deps = {
    ...fakeDeps({ allowedOrigins: ['https://app.example'] }),
    authenticate: () => {
      authCalls++;
      return Promise.reject(new ApiError(401, 'unauthorized', 'no'));
    },
  };
  const h = createHandler(
    {
      name: 't',
      methods: ['POST'],
      run: () => Promise.resolve({}),
    },
    deps,
  );
  const bad = await h(jsonRequest('GET'));
  assertEquals(bad.status, 405);
  assertEquals(bad.headers.get('allow'), 'POST');
  const pre = await h(jsonRequest('OPTIONS', undefined, { origin: 'https://app.example' }));
  assertEquals(pre.status, 204);
  assertEquals(pre.headers.get('access-control-allow-origin'), 'https://app.example');
  assertEquals(authCalls, 0);
  const unauth = await h(jsonRequest('POST', {}));
  assertEquals(unauth.status, 401);
});

Deno.test('CORS : origine exacte seulement, jamais de joker', () => {
  const req = (origin: string) => jsonRequest('POST', {}, { origin });
  const allowed = ['https://a.example'];
  const get = (r: Request, list: string[]) =>
    corsHeaders(r, list, ['POST'])['Access-Control-Allow-Origin'];
  assertEquals(get(req('https://a.example'), allowed), 'https://a.example');
  assertEquals(get(req('https://evil.example'), allowed), undefined);
  assertEquals(get(req('https://a.example'), []), undefined);
  assertEquals(parseAllowedOrigins(' https://a , ,https://b '), ['https://a', 'https://b']);
  assertEquals(parseAllowedOrigins(undefined), []);
});

Deno.test('le contexte porte l utilisateur, l horloge et le limiteur', async () => {
  const deps = fakeDeps();
  const res = await createHandler(
    {
      name: 't',
      methods: ['POST'],
      run: async (ctx) => {
        await ctx.rateLimit.hit(ctx.userId, 'export', 1, 60);
        return { user: ctx.userId, at: ctx.now().toISOString() };
      },
    },
    deps,
  )(jsonRequest('POST', {}));
  assertEquals(await res.json(), {
    user: USER_ID,
    at: '2026-12-01T12:00:00.000Z',
  });
  assertEquals(deps.hits, ['export']);
});

Deno.test('une Response renvoyée garde ses en-têtes et reçoit ceux de base', async () => {
  const res = await createHandler(
    {
      name: 't',
      methods: ['GET'],
      run: () => Promise.resolve(new Response('x', { headers: { 'x-a': '1' } })),
    },
    fakeDeps(),
  )(jsonRequest('GET'));
  assertEquals(res.headers.get('x-a'), '1');
  assertEquals(res.headers.get('x-content-type-options'), 'nosniff');
});

Deno.test('validation : JSON invalide, schéma, taille', async () => {
  const schema = z.object({ n: z.number().int().min(1) }).strict();
  assertEquals(await parseJson(jsonRequest('POST', { n: 2 }), schema), {
    n: 2,
  });
  const bad = await assertRejects(
    () => parseJson(new Request('http://x', { method: 'POST', body: '{nope' }), schema),
    ApiError,
  );
  assertEquals(bad.code, 'invalid_json');
  const wrong = await assertRejects(
    () => parseJson(jsonRequest('POST', { n: 0 }), schema),
    ApiError,
  );
  assertEquals([wrong.status, wrong.code], [400, 'invalid_input']);
  const extra = await assertRejects(
    () => parseJson(jsonRequest('POST', { n: 1, x: 1 }), schema),
    ApiError,
  );
  assertEquals(extra.status, 400);
  const big = await assertRejects(
    () =>
      parseJson(
        new Request('http://x', {
          method: 'POST',
          body: 'a'.repeat(MAX_JSON_BYTES + 1),
        }),
        schema,
      ),
    ApiError,
  );
  assertEquals(big.status, 413);
  const declared = await assertRejects(
    () =>
      parseJson(
        jsonRequest(
          'POST',
          {},
          {
            'content-length': String(MAX_JSON_BYTES + 1),
          },
        ),
        schema,
      ),
    ApiError,
  );
  assertEquals(declared.status, 413);
});

Deno.test('isUuid', () => {
  assert(isUuid(USER_ID));
  assert(!isUuid('../etc/passwd'));
  assert(!isUuid('AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA'));
});

Deno.test('limiteur : autorise, refuse en 429 avec Retry-After, échoue fermé', async () => {
  const calls: unknown[] = [];
  const mk = (data: unknown, error: { message: string } | null = null) =>
    createRateLimiter({
      rpc: (fn, args) => {
        calls.push([fn, args]);
        return Promise.resolve({ data, error });
      },
    });
  await mk(true).hit(USER_ID, 'export', 3, 3600);
  assertEquals(calls[0], [
    'api_hit_rate_limit',
    {
      p_user_id: USER_ID,
      p_action: 'export',
      p_max: 3,
      p_window_seconds: 3600,
    },
  ]);
  const denied = await assertRejects(() => mk(false).hit(USER_ID, 'export', 3, 3600), ApiError);
  assertEquals([denied.status, denied.headers['Retry-After']], [429, '3600']);
  await assertRejects(
    () => mk(null, { message: 'down' }).hit(USER_ID, 'export', 3, 60),
    Error,
    'down',
  );
  assertEquals(tooManyRequests(0.2).headers['Retry-After'], '1');
});
