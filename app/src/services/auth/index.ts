/**
 * SEAM (lead) — AuthService access. The `auth` agent replaces `createDefaultAuthService` with the
 * Supabase implementation (configured when EXPO_PUBLIC_SUPABASE_URL / _PUBLISHABLE_KEY are set)
 * and keeps the offline one as the fallback. Screens use `useAuthState()` / `getAuthService()`.
 */
import { useSyncExternalStore } from 'react';

import { AuthError, type AuthService, type AuthState } from '@/services/contracts';

/** No backend in this build: the account UI is hidden, every call fails with `notConfigured`. */
export function createOfflineAuthService(): AuthService {
  const state: AuthState = { status: 'signedOut' };
  const no = () => Promise.reject(new AuthError('notConfigured'));
  return {
    configured: false,
    getState: () => state,
    onChange: () => () => {},
    signUpWithEmail: no,
    signInWithEmail: no,
    sendMagicLink: no,
    resendVerification: no,
    sendPasswordReset: no,
    updatePassword: no,
    signInWithGoogle: no,
    signInWithApple: no,
    isAppleAvailable: () => Promise.resolve(false),
    handleDeepLink: () => Promise.resolve('ignored'),
    signOut: () => Promise.resolve(),
    deleteAccount: no,
  };
}

function createDefaultAuthService(): AuthService {
  return createOfflineAuthService();
}

let current: AuthService | null = null;

export function getAuthService(): AuthService {
  if (!current) current = createDefaultAuthService();
  return current;
}

/** Tests: inject a mock (null resets to the default on next get). */
export function setAuthService(s: AuthService | null): void {
  current = s;
}

export function useAuthState(): AuthState {
  const svc = getAuthService();
  return useSyncExternalStore(svc.onChange, svc.getState, svc.getState);
}
