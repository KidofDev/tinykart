// Câblage production : seul fichier (avec les `index.ts`) qui touche à `@supabase/server`.
// Les tests des fonctions n'importent jamais ce module : ils injectent un `HandlerDeps` factice.
import { createSupabaseContext } from '@supabase/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError, unauthorized } from './errors.ts';
import {
  createHandler,
  createServiceHandler,
  type ServiceOptions,
  type FunctionOptions,
  type HandlerDeps,
  parseAllowedOrigins,
  type Principal,
} from './http.ts';
import { createRateLimiter } from './rate-limit.ts';

export function productionDeps(): HandlerDeps {
  return {
    allowedOrigins: parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS')),
    rateLimiter: (admin: SupabaseClient) => createRateLimiter(admin),
    authenticate: async (req): Promise<Principal> => {
      const { data: ctx, error } = await createSupabaseContext(req, {
        auth: 'user',
      });
      if (error || !ctx) {
        throw error?.status === 401 || !error
          ? unauthorized()
          : new ApiError(error.status, 'unauthorized', error.message);
      }
      const userId = ctx.userClaims?.id;
      if (!userId) throw unauthorized();
      return {
        userId,
        user: ctx.supabase as SupabaseClient,
        admin: ctx.supabaseAdmin as SupabaseClient,
      };
    },
  };
}

/**
 * `export default serve({ ... })` dans chaque `index.ts`.
 * `verify_jwt = false` dans config.toml : la vérification est faite ici (`auth: 'user'`), ce qui
 * laisse passer le preflight CORS (sans en-tête Authorization) et renvoie nos erreurs JSON.
 */
export function serve(opts: FunctionOptions) {
  return { fetch: createHandler(opts, productionDeps()) };
}

/**
 * Fonctions appelées par pg_cron / pg_net avec la clé secrète (`auth: 'secret'`) :
 * `apikey: <clé secrète>` dans la requête, jamais dans le dépôt (Vault côté base).
 */
export function serveService(opts: ServiceOptions) {
  return {
    fetch: createServiceHandler(opts, {
      authenticate: async (req) => {
        const { data: ctx, error } = await createSupabaseContext(req, { auth: 'secret' });
        if (error || !ctx) throw unauthorized();
        return { admin: ctx.supabaseAdmin as SupabaseClient };
      },
    }),
  };
}
