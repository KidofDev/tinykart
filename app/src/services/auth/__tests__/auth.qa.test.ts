/**
 * AuthService — qa complements: every Supabase / native error code mapped, silent cancellation
 * (Google and Apple), deletion then sign-out order, sign-out without network, and the offline
 * services of a build without backend (no account, no network, sync disabled).
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import { AuthError, type AuthErrorCode } from '@/services/contracts';
import { createDisabledSyncService, getSyncService, setSyncService } from '@/services/sync';

import {
  createOfflineAuthService,
  getAuthService,
  isGoogleSignInAvailable,
  setAuthService,
} from '..';
import { isBackendConfigured, readAuthEnv } from '../client';
import { isCancelled, toAuthError } from '../errors';
import type { NativeSignIn } from '../native';
import { createSupabaseAuthService } from '../supabase';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

const user = {
  id: 'u1',
  email: 'p@x.fr',
  email_confirmed_at: '2026-11-30T10:00:00Z',
  created_at: '2026-11-30T09:00:00Z',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {},
  aud: 'authenticated',
};

function setup(over: Partial<NativeSignIn> = {}) {
  const calls: string[] = [];
  const ok = <T>(data: T) => Promise.resolve({ data, error: null });
  const auth = {
    onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
    signInWithPassword: jest.fn(() => ok({ user, session: { user } })),
    signInWithIdToken: jest.fn(() => ok({ user, session: { user } })),
    signOut: jest.fn(() => {
      calls.push('signOut');
      return Promise.resolve({ error: null });
    }),
    startAutoRefresh: jest.fn(),
    stopAutoRefresh: jest.fn(),
  };
  const rpc = jest.fn(() => ok(null));
  const invoke = jest.fn(() => {
    calls.push('delete-account');
    return ok({ status: 'deleted' });
  });
  const natives: NativeSignIn = {
    googleAvailable: () => true,
    google: jest.fn(async () => 'g-token'),
    googleSignOut: jest.fn(async () => {}),
    appleAvailable: jest.fn(async () => true),
    apple: jest.fn(async () => 'a-token'),
    ...over,
  };
  const onAccountDeleted = jest.fn(async () => {
    calls.push('wipeSync');
  });
  const svc = createSupabaseAuthService({
    client: { auth, rpc, functions: { invoke } } as unknown as SupabaseClient,
    natives,
    createNonce: async () => ({ raw: 'r', hashed: 'h' }),
    onAccountDeleted,
    appState: null,
  });
  return { svc, auth, rpc, natives, calls, onAccountDeleted };
}

describe('error codes → AuthErrorCode (UI shows cause + fix, never the raw code)', () => {
  const table: [unknown, AuthErrorCode][] = [
    [{ code: 'invalid_credentials' }, 'invalidCredentials'],
    [{ code: 'user_not_found' }, 'invalidCredentials'],
    [{ code: 'email_not_confirmed' }, 'emailNotConfirmed'],
    [{ code: 'user_already_exists' }, 'emailTaken'],
    [{ code: 'email_exists' }, 'emailTaken'],
    [{ code: 'identity_already_exists' }, 'emailTaken'],
    [{ code: 'weak_password' }, 'weakPassword'],
    [{ name: 'AuthWeakPasswordError', message: 'x' }, 'weakPassword'],
    [{ code: 'email_address_invalid' }, 'invalidEmail'],
    [{ code: 'over_email_send_rate_limit' }, 'rateLimited'],
    [{ status: 429, message: 'Too many' }, 'rateLimited'],
    [{ code: 'request_timeout' }, 'network'],
    [{ name: 'AuthRetryableFetchError', message: '' }, 'network'],
    [new TypeError('Network request failed'), 'network'],
    [{ code: 'signup_disabled' }, 'notConfigured'],
    [{ code: 'otp_expired' }, 'linkInvalid'],
    [{ code: 'flow_state_not_found' }, 'linkInvalid'],
    [{ name: 'AuthPKCECodeVerifierMissingError', message: 'x' }, 'linkInvalid'],
    [{ code: 'PLAY_SERVICES_NOT_AVAILABLE' }, 'playServices'],
    // native cancellations: Apple, Google (Android 12501, iOS -5, string code)
    [{ code: 'ERR_REQUEST_CANCELED' }, 'cancelled'],
    [{ code: 'SIGN_IN_CANCELLED' }, 'cancelled'],
    [{ code: 12501 }, 'cancelled'],
    [{ code: -5 }, 'cancelled'],
    [{ message: 'Invalid login credentials' }, 'invalidCredentials'],
    [{ message: 'User already registered' }, 'emailTaken'],
    [{ message: 'something odd' }, 'unknown'],
    ['plain string', 'unknown'],
    [null, 'unknown'],
  ];
  it.each(table)('%p → %s', (input, code) => {
    const e = toAuthError(input);
    expect(e).toBeInstanceOf(AuthError);
    expect(e.code).toBe(code);
    expect(isCancelled(input)).toBe(code === 'cancelled');
  });
});

describe('cancellation is silent', () => {
  it('Apple sheet closed: `cancelled`, Supabase never called, state untouched', async () => {
    const { svc, auth } = setup({
      apple: jest.fn(async () => {
        // native.ts maps the module error with toAuthError
        throw toAuthError(
          Object.assign(new Error('The user canceled'), { code: 'ERR_REQUEST_CANCELED' }),
        );
      }),
    });
    const before = svc.getState();
    await expect(svc.signInWithApple()).rejects.toMatchObject({ code: 'cancelled' });
    expect(auth.signInWithIdToken).not.toHaveBeenCalled();
    expect(svc.getState()).toBe(before);
  });

  it('Google account picker closed (Android code 12501)', async () => {
    const { svc, auth } = setup({
      google: jest.fn(async () => {
        throw toAuthError(Object.assign(new Error('cancelled'), { code: '12501' }));
      }),
    });
    await expect(svc.signInWithGoogle()).rejects.toMatchObject({ code: 'cancelled' });
    expect(auth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('Apple not available on this device: notConfigured, no sheet', async () => {
    const { svc, natives } = setup({ appleAvailable: jest.fn(async () => false) });
    await expect(svc.signInWithApple()).rejects.toMatchObject({ code: 'notConfigured' });
    expect(natives.apple).not.toHaveBeenCalled();
  });
});

describe('account deletion then sign-out', () => {
  it('order: RPC first, then local sign-out, then the sync state is wiped', async () => {
    const { svc, calls } = setup();
    await svc.signInWithEmail('p@x.fr', 'abc12345');
    await svc.deleteAccount();
    expect(calls).toEqual(['delete-account', 'signOut', 'wipeSync']);
    expect(svc.getState()).toEqual({ status: 'signedOut' });
  });

  it('sign-out without network still signs out locally', async () => {
    const { svc, auth } = setup();
    await svc.signInWithEmail('p@x.fr', 'abc12345');
    auth.signOut.mockImplementationOnce(() =>
      Promise.reject(new TypeError('Network request failed')),
    );
    await svc.signOut();
    expect(svc.getState()).toEqual({ status: 'signedOut' });
  });

  // BUGS.md (qa, vague 2): when wiping the local sync state fails after a SUCCESSFUL deletion,
  // deleteAccount rejects: the sheet shows an error although the account no longer exists.
  it.failing('a failing local wipe does not turn a done deletion into an error', async () => {
    const { svc, onAccountDeleted } = setup();
    await svc.signInWithEmail('p@x.fr', 'abc12345');
    onAccountDeleted.mockImplementationOnce(async () => {
      throw new Error('SQLITE_BUSY');
    });
    await expect(svc.deleteAccount()).resolves.toBeUndefined();
  });
});

describe('build without backend (no app/.env): everything offline', () => {
  afterEach(() => {
    setAuthService(null);
    setSyncService(null);
  });

  it('the jest environment has no backend configured', () => {
    expect(isBackendConfigured(readAuthEnv())).toBe(false);
    // only https URLs count (a plain http URL never enables the network code)
    expect(
      isBackendConfigured({
        url: 'http://x.supabase.co',
        key: 'k',
        googleWebClientId: '',
        googleIosClientId: '',
      }),
    ).toBe(false);
    expect(
      isBackendConfigured({
        url: 'https://x.supabase.co',
        key: 'k',
        googleWebClientId: '',
        googleIosClientId: '',
      }),
    ).toBe(true);
  });

  it('getAuthService() is the offline service: no account UI, every call refused', async () => {
    const svc = getAuthService();
    expect(svc.configured).toBe(false);
    expect(svc.getState()).toEqual({ status: 'signedOut' });
    expect(isGoogleSignInAvailable()).toBe(false);
    expect(await svc.isAppleAvailable()).toBe(false);
    expect(await svc.handleDeepLink('chronokart://account/callback?code=x')).toBe('ignored');
    await expect(svc.signOut()).resolves.toBeUndefined();
    for (const call of [
      () => svc.signUpWithEmail('a@b.fr', 'abc12345'),
      () => svc.signInWithEmail('a@b.fr', 'abc12345'),
      () => svc.sendMagicLink('a@b.fr'),
      () => svc.resendVerification('a@b.fr'),
      () => svc.sendPasswordReset('a@b.fr'),
      () => svc.updatePassword('abc12345'),
      () => svc.signInWithGoogle(),
      () => svc.signInWithApple(),
      () => svc.deleteAccount(),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: 'notConfigured' });
    }
    const listener = jest.fn();
    svc.onChange(listener)();
    expect(listener).not.toHaveBeenCalled();
  });

  it('getSyncService() is disabled: no queue, nothing to import, no network', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(() => {
      throw new Error('network must not be used');
    });
    try {
      const sync = getSyncService();
      expect(sync.getStatus()).toEqual({ state: 'disabled', lastSyncedAt: null, pending: 0 });
      sync.start();
      sync.markDirty('session', 's1', 'upsert');
      await sync.syncNow();
      expect(await sync.localOnlyCount()).toEqual({ sessions: 0, tracks: 0 });
      expect(await sync.importLocal(() => {})).toEqual({ sessions: 0, tracks: 0 });
      await expect(sync.exportMyData()).rejects.toThrow();
      sync.stop();
      expect(sync.getStatus().state).toBe('disabled');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('the offline services are stable singletons', () => {
    expect(getAuthService()).toBe(getAuthService());
    expect(createOfflineAuthService().configured).toBe(false);
    expect(createDisabledSyncService().getStatus().state).toBe('disabled');
  });
});
