/**
 * SEAM (lead) — the "Account" block of the Settings screen (sign in / profile / sync status /
 * export my data / sign out / delete account). Owned by the `auth` agent; the `ux` agent only
 * places `<AccountSection />` in SettingsScreen. Renders nothing when the backend is not configured.
 */
import { getAuthService } from '@/services/auth';

export function AccountSection() {
  if (!getAuthService().configured) return null;
  return null;
}
