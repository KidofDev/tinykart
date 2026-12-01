import type { z } from 'zod';
import { badRequest, payloadTooLarge } from './errors.ts';

/** Taille maximale d'un corps JSON accepté (les traces passent par Storage, pas par ici). */
export const MAX_JSON_BYTES = 256 * 1024;

/** Lit et valide un corps JSON. Refuse tout ce qui n'est pas du JSON conforme au schéma. */
export async function parseJson<S extends z.ZodTypeAny>(
  req: Request,
  schema: S,
  maxBytes = MAX_JSON_BYTES,
): Promise<z.infer<S>> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > maxBytes) throw payloadTooLarge();
  const text = await req.text();
  if (new TextEncoder().encode(text).length > maxBytes) throw payloadTooLarge();
  let raw: unknown;
  try {
    raw = text.length === 0 ? {} : JSON.parse(text);
  } catch {
    throw badRequest('body must be valid JSON', 'invalid_json');
  }
  return validate(schema, raw);
}

export function validate<S extends z.ZodTypeAny>(schema: S, value: unknown): z.infer<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const first = result.error.issues[0];
    const path = first && first.path.length > 0 ? `${first.path.join('.')}: ` : '';
    throw badRequest(`${path}${first?.message ?? 'invalid input'}`, 'invalid_input');
  }
  return result.data;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (s: string): boolean => UUID_RE.test(s);
