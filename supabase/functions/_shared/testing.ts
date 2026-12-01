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

// ---------------------------------------------------------------- faux backend en mémoire

export interface FakeBackendOptions {
  tables?: Record<string, Record<string, unknown>[]>;
  /** Tables qui répondent « inconnue » (PGRST205), comme avant la migration correspondante. */
  missingTables?: string[];
  files?: Record<string, string[]>;
  userExists?: boolean;
  /** Contenu binaire des objets Storage, clé `<bucket>/<chemin>`. */
  blobs?: Record<string, Uint8Array>;
  /** Erreur renvoyée par `rpc('record_verifications')`. */
  rpcError?: string;
  /** Réponses des RPC par nom ; sans entrée : `{ data: true }`. */
  rpc?: Record<
    string,
    (args: Record<string, unknown>) => { data: unknown; error?: { message: string } }
  >;
  /** Fait échouer une opération : `list:traces`, `remove:traces`, `deleteUser`, `select:sessions`. */
  failures?: string[];
}

/** Backend Supabase minimal : tables filtrables, Storage, suppression d'utilisateur. */
export function fakeBackend(opts: FakeBackendOptions = {}) {
  const tables = structuredClone(opts.tables ?? {});
  const files = structuredClone(opts.files ?? {}) as Record<string, string[]>;
  const state = {
    userExists: opts.userExists ?? true,
    calls: [] as string[],
    rpcCalls: [] as { fn: string; args: Record<string, unknown> }[],
  };
  const blobs = opts.blobs ?? {};
  const fails = new Set(opts.failures ?? []);
  const missing = new Set(opts.missingTables ?? []);

  const matches = (row: Record<string, unknown>, or: string) =>
    or.split(',').some((part) => {
      const [col, op, ...rest] = part.split('.');
      const v = String(row[col as string]);
      if (op === 'eq') return v === rest.join('.');
      if (op === 'neq') return v !== rest.join('.');
      return false;
    });

  function query(table: string) {
    const orFilters: string[] = [];
    const eqs: [string, unknown][] = [];
    const ins: [string, unknown[]][] = [];
    let single = false;
    let order: string[] = [];
    let range: [number, number] | null = null;
    let head = false;
    const run = () => {
      state.calls.push(`select:${table}`);
      if (missing.has(table)) {
        return { data: null, count: null, error: { code: 'PGRST205', message: 'no table' } };
      }
      if (fails.has(`select:${table}`)) {
        return { data: null, count: null, error: { code: 'XX000', message: 'boom' } };
      }
      let rows = (tables[table] ?? []).filter(
        (r) =>
          orFilters.every((f) => matches(r, f)) &&
          eqs.every(([c, v]) => r[c] === v) &&
          ins.every(([c, vs]) => vs.includes(r[c])),
      );
      const count = rows.length;
      for (const key of [...order].reverse()) {
        rows = [...rows].sort((a, b) => String(a[key]).localeCompare(String(b[key])));
      }
      if (range) rows = rows.slice(range[0], range[1] + 1);
      if (single) return { data: rows[0] ?? null, count, error: null };
      return { data: head ? null : rows, count, error: null };
    };
    const q = {
      select: (_cols?: string, o?: { head?: boolean }) => {
        head = o?.head ?? false;
        return q;
      },
      eq: (col: string, value: unknown) => {
        eqs.push([col, value]);
        return q;
      },
      in: (col: string, values: unknown[]) => {
        ins.push([col, values]);
        return q;
      },
      maybeSingle: () => {
        single = true;
        return q;
      },
      or: (f: string) => {
        orFilters.push(f);
        return q;
      },
      order: (col: string) => {
        order = [...order, col];
        return q;
      },
      range: (from: number, to: number) => {
        range = [from, to];
        return q;
      },
      // deno-lint-ignore no-explicit-any
      then: (res: (v: any) => unknown, rej?: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(res, rej),
    };
    return q;
  }

  const admin = asClient({
    from: (table: string) => query(table),
    rpc: (fn: string, args: Record<string, unknown>) => {
      state.rpcCalls.push({ fn, args });
      const custom = opts.rpc?.[fn];
      if (custom) {
        const out = custom(args);
        return Promise.resolve({ data: out.data, error: out.error ?? null });
      }
      if (fn === 'record_verifications' && opts.rpcError) {
        return Promise.resolve({ data: null, error: { message: opts.rpcError } });
      }
      return Promise.resolve({ data: true, error: null });
    },
    storage: {
      from: (bucket: string) => ({
        list: (prefix: string, o: { limit?: number } = {}) => {
          state.calls.push(`list:${bucket}`);
          if (fails.has(`list:${bucket}`)) {
            return Promise.resolve({ data: null, error: { message: 'boom' } });
          }
          const names = (files[bucket] ?? [])
            .filter((p) => p.startsWith(`${prefix}/`))
            .map((p) => p.slice(prefix.length + 1))
            .slice(0, o.limit ?? 100);
          return Promise.resolve({
            data: names.map((name) => ({ id: `id-${name}`, name })),
            error: null,
          });
        },
        remove: (paths: string[]) => {
          state.calls.push(`remove:${bucket}`);
          if (fails.has(`remove:${bucket}`)) {
            return Promise.resolve({ data: null, error: { message: 'boom' } });
          }
          files[bucket] = (files[bucket] ?? []).filter((p) => !paths.includes(p));
          return Promise.resolve({ data: paths.map((name) => ({ name })), error: null });
        },
        download: (path: string) => {
          const bytes = blobs[`${bucket}/${path}`];
          return Promise.resolve(
            bytes
              ? { data: new Blob([bytes as BlobPart]), error: null }
              : { data: null, error: { message: 'Object not found' } },
          );
        },
        createSignedUrls: (paths: string[], ttl: number) =>
          Promise.resolve({
            data: paths.map((path) => ({
              path,
              error: null,
              signedUrl: `https://signed.example/${bucket}/${path}?ttl=${ttl}`,
            })),
            error: null,
          }),
      }),
    },
    auth: {
      admin: {
        getUserById: (id: string) =>
          Promise.resolve(
            state.userExists
              ? {
                  data: {
                    user: {
                      id,
                      email: 'pilote@example.com',
                      created_at: '2026-01-02T03:04:05Z',
                      last_sign_in_at: '2026-11-30T10:00:00Z',
                      email_confirmed_at: '2026-01-02T03:05:00Z',
                      phone: '',
                      app_metadata: { providers: ['google'] },
                      user_metadata: {
                        full_name: 'Léa Pilote',
                        avatar_url: 'https://lh3.example/a.png',
                        locale: 'fr',
                        provider_token: 'ya29.SECRET',
                      },
                      identities: [
                        {
                          identity_id: 'internal-1',
                          id: '1234567890',
                          user_id: id,
                          provider: 'google',
                          created_at: '2026-01-02T03:04:05Z',
                          last_sign_in_at: '2026-11-30T10:00:00Z',
                          identity_data: {
                            email: 'pilote@example.com',
                            email_verified: true,
                            full_name: 'Léa Pilote',
                            sub: '1234567890',
                            access_token: 'ya29.SECRET',
                            refresh_token: 'rt.SECRET',
                          },
                        },
                      ],
                    },
                  },
                  error: null,
                }
              : { data: { user: null }, error: { status: 404, message: 'User not found' } },
          ),
        deleteUser: (id: string) => {
          state.calls.push(`deleteUser:${id}`);
          if (fails.has('deleteUser')) {
            return Promise.resolve({ data: null, error: { status: 500, message: 'boom' } });
          }
          if (!state.userExists) {
            return Promise.resolve({
              data: null,
              error: { status: 404, code: 'user_not_found', message: 'User not found' },
            });
          }
          state.userExists = false;
          for (const [name, rows] of Object.entries(tables)) {
            tables[name] = rows.filter((r) => !Object.values(r).includes(id));
          }
          return Promise.resolve({ data: { user: null }, error: null });
        },
      },
    },
  });
  return { admin, tables, files, state };
}
