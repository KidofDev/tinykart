// Doubles de test partagés par les fonctions : aucun accès réseau.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { HandlerDeps, Principal } from './http.ts';
import type { RateLimiter } from './rate-limit.ts';

export const USER_ID = '11111111-1111-4111-8111-111111111111';

export interface FakeClient {
  // deno-lint-ignore no-explicit-any
  [key: string]: any;
}

export const asClient = (fake: FakeClient): SupabaseClient => fake as unknown as SupabaseClient;

export function fakeDeps(
  overrides: Partial<HandlerDeps> & { principal?: Partial<Principal> } = {},
): HandlerDeps & { hits: string[] } {
  const hits: string[] = [];
  const limiter: RateLimiter = {
    hit(_user, action) {
      hits.push(action);
      return Promise.resolve();
    },
  };
  const { principal, ...rest } = overrides;
  return {
    hits,
    allowedOrigins: [],
    now: () => new Date('2026-12-01T12:00:00Z'),
    log: () => {},
    rateLimiter: () => limiter,
    authenticate: () =>
      Promise.resolve({
        userId: USER_ID,
        user: asClient({}),
        admin: asClient({}),
        ...principal,
      }),
    ...rest,
  };
}

export function jsonRequest(
  method: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request('http://localhost/fn', {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
