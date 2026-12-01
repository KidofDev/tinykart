/**
 * SEAM (lead) — AuthService access. Supabase implementation when the build has
 * EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, offline one otherwise
 * (no account UI, no network call). Screens use `useAuthState()` / `getAuthService()`.
 */
import { useSyncExternalStore } from 'react';

import { AuthError, type AuthService, type AuthState } from '@/services/contracts';

import { getSupabaseClient, readAuthEnv } from './client';
import { createNativeSignIn, createNonce } from './native';
import { createSupabaseAuthService, type SupabaseAuthService } from './supabase';

export { toAuthError, isCancelled } from './errors';
export { AUTH_REDIRECT, RESET_REDIRECT } from './supabase';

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
    reauthenticate: no,
    signInWithGoogle: no,
    signInWithApple: no,
    isAppleAvailable: () => Promise.resolve(false),
    handleDeepLink: () => Promise.resolve('ignored'),
    signOut: () => Promise.resolve(),
    deleteAccount: no,
  };
}

function createDefaultAuthService(): AuthService {
  const env = readAuthEnv();
  const client = getSupabaseClient();
  if (!client) return createOfflineAuthService();
  return createSupabaseAuthService({
    client,
    natives: createNativeSignIn({
      webClientId: env.googleWebClientId,
      iosClientId: env.googleIosClientId,
    }),
    createNonce,
    onAccountDeleted: async () => {
      const sync = await import('@/services/sync');
      await sync.resetSyncLocalState();
    },
  });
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

const extra = (): Partial<SupabaseAuthService> => getAuthService() as Partial<SupabaseAuthService>;

/** Google button visibility (client IDs present for this platform). */
export function isGoogleSignInAvailable(): boolean {
  const svc = getAuthService();
  if (!svc.configured) return false;
  return extra().isGoogleAvailable?.() ?? true;
}

/** A recovery link was opened: the "new password" form must be shown. */
export function isInPasswordRecovery(): boolean {
  return extra().inRecovery?.() ?? false;
}

/** Leaves the "check your inbox" state (wrong address, back to the form). */
export function clearPendingVerification(): void {
  extra().clearPending?.();
}
