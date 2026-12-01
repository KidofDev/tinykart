/** Erreurs HTTP homogènes : `{ "error": { "code": "...", "message": "..." } }`. */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const badRequest = (message: string, code = 'invalid_request') =>
  new ApiError(400, code, message);
export const unauthorized = (message = 'authentication required') =>
  new ApiError(401, 'unauthorized', message);
export const forbidden = (message = 'forbidden') => new ApiError(403, 'forbidden', message);
export const notFound = (message = 'not found') => new ApiError(404, 'not_found', message);
export const methodNotAllowed = (allowed: string[]) =>
  new ApiError(405, 'method_not_allowed', 'method not allowed', {
    Allow: allowed.join(', '),
  });
export const payloadTooLarge = (message = 'payload too large') =>
  new ApiError(413, 'payload_too_large', message);
export const tooManyRequests = (retryAfterSeconds: number) =>
  new ApiError(429, 'rate_limited', 'too many requests', {
    'Retry-After': String(Math.max(1, Math.ceil(retryAfterSeconds))),
  });
export const upstream = (message = 'upstream service failed') =>
  new ApiError(502, 'upstream_error', message);

export function errorBody(code: string, message: string) {
  return { error: { code, message } };
}

/** Réponse d'erreur. Les erreurs inconnues deviennent un 500 sans détail (journalisées côté serveur). */
export function toErrorResponse(
  err: unknown,
  base: Record<string, string>,
  log: (message: string, err: unknown) => void = (m, e) => console.error(m, e),
): Response {
  if (err instanceof ApiError) {
    return Response.json(errorBody(err.code, err.message), {
      status: err.status,
      headers: { ...base, ...err.headers },
    });
  }
  log('unhandled error', err);
  return Response.json(errorBody('internal', 'internal error'), {
    status: 500,
    headers: base,
  });
}
