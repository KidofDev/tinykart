/**
 * Every Supabase / native sign-in failure becomes an `AuthError(code)`; the UI shows
 * `auth:errors.<code>` (cause + fix) and stays silent on `cancelled`.
 * Duck-typed on `{ name, code, status, message }` so it works with any supabase-js error class
 * and with native module errors (Google Sign-In, Apple).
 */
import { AuthError, type AuthErrorCode } from '@/services/contracts';

interface ErrorLike {
  name?: string;
  code?: string | number;
  status?: number;
  message?: string;
}

const BY_SUPABASE_CODE: Record<string, AuthErrorCode> = {
  invalid_credentials: 'invalidCredentials',
  user_not_found: 'invalidCredentials',
  email_not_confirmed: 'emailNotConfirmed',
  provider_email_needs_verification: 'emailNotConfirmed',
  user_already_exists: 'emailTaken',
  email_exists: 'emailTaken',
  identity_already_exists: 'emailTaken',
  weak_password: 'weakPassword',
  same_password: 'weakPassword',
  email_address_invalid: 'invalidEmail',
  email_address_not_authorized: 'invalidEmail',
  validation_failed: 'invalidEmail',
  over_request_rate_limit: 'rateLimited',
  over_email_send_rate_limit: 'rateLimited',
  over_sms_send_rate_limit: 'rateLimited',
  request_timeout: 'network',
  signup_disabled: 'notConfigured',
  provider_disabled: 'notConfigured',
  email_provider_disabled: 'notConfigured',
  otp_expired: 'linkInvalid',
  flow_state_expired: 'linkInvalid',
  flow_state_not_found: 'linkInvalid',
  bad_code_verifier: 'linkInvalid',
  bad_jwt: 'invalidCredentials',
  session_not_found: 'invalidCredentials',
  session_expired: 'invalidCredentials',
  reauthentication_not_valid: 'invalidCode',
  reauthentication_needed: 'reauthRequired',
};

/** Native cancellation codes: Apple (`ERR_REQUEST_CANCELED`), Google (`SIGN_IN_CANCELLED`, `12501`). */
const CANCEL_CODES = new Set([
  'ERR_REQUEST_CANCELED',
  'ERR_CANCELED',
  'SIGN_IN_CANCELLED',
  'IN_PROGRESS',
  '12501',
  '-5',
]);

export function toAuthError(e: unknown): AuthError {
  if (e instanceof AuthError) return e;
  const err = (typeof e === 'object' && e !== null ? e : { message: String(e) }) as ErrorLike;
  const code = err.code == null ? '' : String(err.code);
  const msg = err.message ?? '';
  if (CANCEL_CODES.has(code)) return new AuthError('cancelled', msg);
  if (code === 'PLAY_SERVICES_NOT_AVAILABLE') return new AuthError('playServices', msg);
  const mapped = BY_SUPABASE_CODE[code];
  if (mapped) return new AuthError(mapped, msg);
  if (err.name === 'AuthPKCECodeVerifierMissingError' || /code verifier/i.test(msg)) {
    return new AuthError('linkInvalid', msg); // the link was not requested on this phone
  }
  if (err.name === 'AuthWeakPasswordError') return new AuthError('weakPassword', msg);
  if (err.name === 'AuthRetryableFetchError' || err.name === 'FunctionsFetchError') {
    return new AuthError('network', msg);
  }
  if (err.name === 'FunctionsRelayError') return new AuthError('network', msg);
  if (err.status === 429) return new AuthError('rateLimited', msg);
  if (/network request failed|failed to fetch|fetch failed|network|timed? ?out/i.test(msg)) {
    return new AuthError('network', msg);
  }
  if (/invalid login credentials/i.test(msg)) return new AuthError('invalidCredentials', msg);
  if (/email not confirmed/i.test(msg)) return new AuthError('emailNotConfirmed', msg);
  if (/already registered|already exists/i.test(msg)) return new AuthError('emailTaken', msg);
  if (/password should be|weak password/i.test(msg)) return new AuthError('weakPassword', msg);
  if (/invalid.*email|email.*invalid/i.test(msg)) return new AuthError('invalidEmail', msg);
  if (/rate limit/i.test(msg)) return new AuthError('rateLimited', msg);
  return new AuthError('unknown', msg);
}

export const isCancelled = (e: unknown): boolean => toAuthError(e).code === 'cancelled';
