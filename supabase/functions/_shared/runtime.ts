// Câblage production : seul fichier (avec les `index.ts`) qui touche à `@supabase/server`.
// Les tests des fonctions n'importent jamais ce module : ils injectent un `HandlerDeps` factice.
import { createSupabaseContext } from '@supabase/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError, unauthorized } from './errors.ts';
import {
  createHandler,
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
