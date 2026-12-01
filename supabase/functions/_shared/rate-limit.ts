import { tooManyRequests } from './errors.ts';

/**
 * Limitation de débit par utilisateur et par action, tenue dans Postgres
 * (`private.rate_limits`, DATA_MODEL §2.9) pour survivre aux instances d'Edge Function.
 *
 * Le compteur est incrémenté par la fonction SQL `public.api_hit_rate_limit`, réservée au rôle
 * `service_role` (voir le compte-rendu `api` : à fournir par `db`, le schéma `private` n'est pas
 * exposé à PostgREST). Elle renvoie `true` si l'appel est permis, `false` s'il dépasse `max`.
 */
export interface RateLimiter {
  /** Lève `rate_limited` (429 + Retry-After) quand la limite est dépassée. */
  hit(userId: string, action: string, max: number, windowSeconds: number): Promise<void>;
}

/** Sous-ensemble de supabase-js utilisé ici : permet d'injecter un faux client dans les tests. */
export interface RpcClient {
  rpc(
    fn: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export const RATE_LIMIT_RPC = 'api_hit_rate_limit';

export function createRateLimiter(admin: RpcClient): RateLimiter {
  return {
    async hit(userId, action, max, windowSeconds) {
      const { data, error } = await admin.rpc(RATE_LIMIT_RPC, {
        p_user_id: userId,
        p_action: action,
        p_max: max,
        p_window_seconds: windowSeconds,
      });
      if (error) {
        // Fail closed : sans compteur on ne sait pas si l'appel est abusif.
        throw new Error(`rate limit check failed: ${error.message}`);
      }
      if (data !== true) throw tooManyRequests(windowSeconds);
    },
  };
}
