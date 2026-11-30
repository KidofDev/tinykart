/** Live validation of the e-mail form (pure, tested). */

/** Pragmatic check: something@domain.tld, no spaces. The server has the final word. */
export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email.trim());
}

export const MIN_PASSWORD = 8;

export type PasswordIssue =
  { key: 'passwordShort'; count: number } | { key: 'passwordWeak' } | null;

/** null = acceptable. Same rule as `supabase/config.toml` (8+, letters and digits). */
export function passwordIssue(pw: string): PasswordIssue {
  if (pw.length < MIN_PASSWORD) return { key: 'passwordShort', count: MIN_PASSWORD - pw.length };
  if (!/\p{L}/u.test(pw) || !/\d/.test(pw)) return { key: 'passwordWeak' };
  return null;
}
