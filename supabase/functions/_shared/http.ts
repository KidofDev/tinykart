import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError, methodNotAllowed, toErrorResponse } from './errors.ts';
import type { RateLimiter } from './rate-limit.ts';

/** Identité vérifiée de l'appelant + clients Supabase (injectés : testables sans réseau). */
export interface Principal {
  userId: string;
  /** Client sous RLS (jeton de l'appelant). */
  user: SupabaseClient;
  /** Client service_role : contourne la RLS, toujours filtrer par `userId`. */
  admin: SupabaseClient;
}

export interface FunctionContext extends Principal {
  req: Request;
  rateLimit: RateLimiter;
  now: () => Date;
}

export interface FunctionOptions {
  name: string;
  methods: string[];
  /** Renvoie une `Response`, ou une valeur sérialisée en JSON (200). */
  run: (ctx: FunctionContext) => Promise<unknown>;
}

export interface HandlerDeps {
  /** Vérifie le jeton et fabrique les clients ; lève `ApiError` 401 sinon. */
  authenticate: (req: Request) => Promise<Principal>;
  rateLimiter: (admin: SupabaseClient) => RateLimiter;
  /** Origines CORS autorisées (liste exacte). Vide : aucune origine navigateur. */
  allowedOrigins: string[];
  now?: () => Date;
  log?: (message: string, err: unknown) => void;
}

const BASE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
} as const;

export function parseAllowedOrigins(value: string | undefined | null): string[] {
  return (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** En-têtes CORS pour cette requête : uniquement si l'`Origin` est exactement autorisée. */
export function corsHeaders(req: Request, allowed: string[], methods: string[]) {
  const origin = req.headers.get('origin');
  const headers: Record<string, string> = { ...BASE_HEADERS, Vary: 'Origin' };
  if (origin && allowed.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = [...methods, 'OPTIONS'].join(', ');
    headers['Access-Control-Allow-Headers'] = 'authorization, content-type, apikey';
    headers['Access-Control-Max-Age'] = '600';
  }
  return headers;
}

export function createHandler(
  opts: FunctionOptions,
  deps: HandlerDeps,
): (req: Request) => Promise<Response> {
  return async (req) => {
    const base = corsHeaders(req, deps.allowedOrigins, opts.methods);
    try {
      if (req.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: base });
      }
      if (!opts.methods.includes(req.method)) {
        throw methodNotAllowed(opts.methods);
      }
      const principal = await deps.authenticate(req);
      const ctx: FunctionContext = {
        ...principal,
        req,
        rateLimit: deps.rateLimiter(principal.admin),
        now: deps.now ?? (() => new Date()),
      };
      const out = await opts.run(ctx);
      if (out instanceof Response) {
        for (const [k, v] of Object.entries(base)) {
          if (!out.headers.has(k)) out.headers.set(k, v);
        }
        return out;
      }
      return Response.json(out, { status: 200, headers: base });
    } catch (err) {
      return toErrorResponse(err, base, deps.log);
    }
  };
}

export { ApiError };

// ---------------------------------------------------------------- appels de service (cron)

/** Contexte d'une fonction appelée par le serveur (pg_cron / pg_net), pas par un utilisateur. */
export interface ServiceContext {
  req: Request;
  admin: SupabaseClient;
  now: () => Date;
}

export interface ServiceOptions {
  name: string;
  methods: string[];
  run: (ctx: ServiceContext) => Promise<unknown>;
}

export interface ServiceDeps {
  /** Vérifie la clé secrète ; lève `ApiError` 401 sinon. */
  authenticate: (req: Request) => Promise<{ admin: SupabaseClient }>;
  now?: () => Date;
  log?: (message: string, err: unknown) => void;
}

/** Pas de CORS : ces fonctions ne sont jamais appelées depuis un navigateur. */
export function createServiceHandler(
  opts: ServiceOptions,
  deps: ServiceDeps,
): (req: Request) => Promise<Response> {
  return async (req) => {
    try {
      if (!opts.methods.includes(req.method)) throw methodNotAllowed(opts.methods);
      const { admin } = await deps.authenticate(req);
      const out = await opts.run({ req, admin, now: deps.now ?? (() => new Date()) });
      return out instanceof Response
        ? out
        : Response.json(out, { status: 200, headers: { 'Cache-Control': 'no-store' } });
    } catch (err) {
      return toErrorResponse(err, { 'Cache-Control': 'no-store' }, deps.log);
    }
  };
}
