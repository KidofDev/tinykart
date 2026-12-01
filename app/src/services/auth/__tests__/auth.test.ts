/**
 * AuthService (Supabase) with a mocked client: chunked SecureStore adapter, error mapping,
 * e-mail sign-up with verification, sign-in, Google cancelled, Apple nonce, deep links, deletion.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import { AuthError, type AuthState } from '@/services/contracts';

import { toAuthError } from '../errors';
import type { NativeSignIn } from '../native';
import { createChunkedStorage, splitUtf8, type KeyValueStore } from '../secureStorage';
import { createSupabaseAuthService, linkParams, toAuthUser } from '../supabase';

// ---------------------------------------------------------------- SecureStore adapter
function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItemAsync: async (k) => data.get(k) ?? null,
    setItemAsync: async (k, v) => {
      if (!/^[A-Za-z0-9._-]+$/.test(k)) throw new Error(`invalid key ${k}`);
      if (new TextEncoder().encode(v).length > 2048) throw new Error('value too large');
      data.set(k, v);
    },
    deleteItemAsync: async (k) => {
      data.delete(k);
    },
  };
}

describe('chunked SecureStore adapter', () => {
  it('splits on UTF-8 bytes without breaking surrogate pairs', () => {
    const s = 'é'.repeat(1000) + '🏁'.repeat(500);
    const parts = splitUtf8(s, 1800);
    expect(parts.join('')).toBe(s);
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(1800);
    expect(parts.length).toBeGreaterThan(1);
    expect(splitUtf8('')).toEqual(['']);
  });

  it('stores a 6 KB session in chunks, reads it back, shrinks and removes it', async () => {
    const store = memoryStore();
    const storage = createChunkedStorage(store);
    const big = JSON.stringify({ access_token: 'a'.repeat(4000), user: { name: 'Zoé 🏎️' } });
    await storage.setItem('sb-abc-auth-token', big);
    expect(Number(store.data.get('sb-abc-auth-token.n'))).toBeGreaterThan(2);
    expect(await storage.getItem('sb-abc-auth-token')).toBe(big);

    await storage.setItem('sb-abc-auth-token', 'small');
    expect(store.data.get('sb-abc-auth-token.n')).toBe('1');
    expect([...store.data.keys()].filter((k) => k.startsWith('sb-abc-auth-token.'))).toEqual([
      'sb-abc-auth-token.0',
      'sb-abc-auth-token.n',
    ]);
    expect(await storage.getItem('sb-abc-auth-token')).toBe('small');

    await storage.removeItem('sb-abc-auth-token');
    expect(store.data.size).toBe(0);
    expect(await storage.getItem('sb-abc-auth-token')).toBeNull();
  });

  it('sanitises keys and returns null when a chunk is missing', async () => {
    const store = memoryStore();
    const storage = createChunkedStorage(store, 10);
    await storage.setItem('weird key/with:chars', 'x'.repeat(35));
    expect(store.data.has('weird_key_with_chars.n')).toBe(true);
    store.data.delete('weird_key_with_chars.2');
    expect(await storage.getItem('weird key/with:chars')).toBeNull();
  });
});

// ---------------------------------------------------------------- error mapping
describe('toAuthError', () => {
  it.each([
    [{ name: 'AuthApiError', code: 'invalid_credentials', status: 400 }, 'invalidCredentials'],
    [{ code: 'email_not_confirmed' }, 'emailNotConfirmed'],
    [{ code: 'user_already_exists' }, 'emailTaken'],
    [{ name: 'AuthWeakPasswordError', message: 'weak' }, 'weakPassword'],
    [{ code: 'email_address_invalid' }, 'invalidEmail'],
    [{ code: 'over_email_send_rate_limit' }, 'rateLimited'],
    [{ status: 429, message: 'slow down' }, 'rateLimited'],
    [{ name: 'AuthRetryableFetchError', message: 'Failed to fetch' }, 'network'],
    [new TypeError('Network request failed'), 'network'],
    [{ code: 'ERR_REQUEST_CANCELED' }, 'cancelled'],
    [{ code: 'SIGN_IN_CANCELLED' }, 'cancelled'],
    [{ code: 'PLAY_SERVICES_NOT_AVAILABLE' }, 'playServices'],
    [{ code: 'provider_disabled' }, 'notConfigured'],
    [{ message: 'Invalid login credentials' }, 'invalidCredentials'],
    ['boom', 'unknown'],
  ])('%p → %s', (input, code) => {
    expect(toAuthError(input).code).toBe(code);
  });

  it('keeps an AuthError as is', () => {
    const e = new AuthError('network');
    expect(toAuthError(e)).toBe(e);
  });
});

// ---------------------------------------------------------------- service with a mocked client
type Listener = (event: string, session: unknown) => void;

const user = (over: Record<string, unknown> = {}) => ({
  id: 'u1',
  email: 'pilote@exemple.fr',
  email_confirmed_at: '2026-11-30T10:00:00Z',
  created_at: '2026-11-30T09:00:00Z',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {},
  aud: 'authenticated',
  ...over,
});

function mockClient() {
  let listener: Listener = () => {};
  const ok = <T>(data: T) => Promise.resolve({ data, error: null });
  const auth = {
    onAuthStateChange: jest.fn((cb: Listener) => {
      listener = cb;
      return { data: { subscription: { unsubscribe: jest.fn() } } };
    }),
    signUp: jest.fn(() => ok({ user: user({ identities: [{ id: 'i1' }] }), session: null })),
    signInWithPassword: jest.fn(() => ok({ user: user(), session: { user: user() } })),
    signInWithIdToken: jest.fn(() => ok({ user: user(), session: { user: user() } })),
    signInWithOtp: jest.fn(() => ok({ user: null, session: null })),
    resend: jest.fn(() => ok({ user: null, session: null })),
    resetPasswordForEmail: jest.fn(() => ok({})),
    updateUser: jest.fn((..._a: unknown[]) => ok({ user: user() })),
    reauthenticate: jest.fn(() => ok({})),
    verifyOtp: jest.fn(() => ok({ user: user(), session: { user: user() } })),
    exchangeCodeForSession: jest.fn(() => ok({ user: user(), session: { user: user() } })),
    setSession: jest.fn(() => ok({ user: user(), session: { user: user() } })),
    signOut: jest.fn(() => Promise.resolve({ error: null })),
    startAutoRefresh: jest.fn(),
    stopAutoRefresh: jest.fn(),
  };
  const rpc = jest.fn(() => ok(null));
  const invoke = jest.fn(() => ok({ status: 'deleted' }));
  return {
    client: { auth, rpc, functions: { invoke } } as unknown as SupabaseClient,
    auth,
    rpc,
    invoke,
    emit: (event: string, session: unknown) => listener(event, session),
  };
}

function natives(over: Partial<NativeSignIn> = {}): NativeSignIn {
  return {
    googleAvailable: () => true,
    google: jest.fn(async () => 'google-id-token'),
    googleSignOut: jest.fn(async () => {}),
    appleAvailable: jest.fn(async () => true),
    apple: jest.fn(async () => 'apple-id-token'),
    ...over,
  };
}

function setup(n: NativeSignIn = natives()) {
  const m = mockClient();
  const onAccountDeleted = jest.fn(async () => {});
  const svc = createSupabaseAuthService({
    client: m.client,
    natives: n,
    createNonce: async () => ({ raw: 'raw-nonce', hashed: 'hashed-nonce' }),
    onAccountDeleted,
    appState: null,
  });
  const states: AuthState[] = [];
  svc.onChange((s) => states.push(s));
  return { ...m, svc, states, onAccountDeleted, natives: n };
}

describe('Supabase AuthService', () => {
  it('starts loading, then follows the initial session', () => {
    const { svc, emit } = setup();
    expect(svc.configured).toBe(true);
    expect(svc.getState()).toEqual({ status: 'loading' });
    emit('INITIAL_SESSION', null);
    expect(svc.getState()).toEqual({ status: 'signedOut' });
    emit('SIGNED_IN', { user: user() });
    expect(svc.getState()).toMatchObject({ status: 'signedIn', user: { id: 'u1' } });
  });

  it('sign-up with e-mail verification → pendingVerification, then the link signs in', async () => {
    const { svc, auth, emit } = setup();
    emit('INITIAL_SESSION', null);
    const r = await svc.signUpWithEmail('  Pilote@Exemple.fr ', 'abc12345');
    expect(r).toEqual({ needsVerification: true });
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'pilote@exemple.fr',
      password: 'abc12345',
      options: { emailRedirectTo: 'chronokart://account/callback' },
    });
    expect(svc.getState()).toEqual({
      status: 'pendingVerification',
      email: 'pilote@exemple.fr',
    });
    // a token refresh without session keeps the pending state
    emit('TOKEN_REFRESHED', null);
    expect(svc.getState().status).toBe('pendingVerification');

    await svc.resendVerification('pilote@exemple.fr');
    expect(auth.resend).toHaveBeenCalledWith({
      type: 'signup',
      email: 'pilote@exemple.fr',
      options: { emailRedirectTo: 'chronokart://account/callback' },
    });

    // the confirmation link brings a PKCE code, exchanged with the verifier stored on this phone
    const res = await svc.handleDeepLink('chronokart://account/callback?code=pkce1');
    expect(res).toBe('signedIn');
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('pkce1');
    expect(svc.getState()).toMatchObject({ status: 'signedIn', user: { emailVerified: true } });
  });

  it('sign-up with an address already used → emailTaken', async () => {
    const { svc, auth } = setup();
    auth.signUp.mockImplementationOnce(() =>
      Promise.resolve({ data: { user: user({ identities: [] }), session: null }, error: null }),
    );
    await expect(svc.signUpWithEmail('a@b.fr', 'abc12345')).rejects.toMatchObject({
      code: 'emailTaken',
    });
  });

  it('sign-in: success and wrong password', async () => {
    const { svc, auth } = setup();
    const u = await svc.signInWithEmail('pilote@exemple.fr', 'abc12345');
    expect(u).toEqual({
      id: 'u1',
      email: 'pilote@exemple.fr',
      emailVerified: true,
      providers: ['email'],
      createdAt: Date.parse('2026-11-30T09:00:00Z'),
    });
    expect(svc.getState().status).toBe('signedIn');

    auth.signInWithPassword.mockImplementationOnce(() =>
      Promise.resolve({
        data: { user: null, session: null },
        error: { name: 'AuthApiError', code: 'invalid_credentials', status: 400 },
      } as never),
    );
    await expect(svc.signInWithEmail('pilote@exemple.fr', 'nope')).rejects.toMatchObject({
      code: 'invalidCredentials',
    });
  });

  it('Google cancelled: silent `cancelled`, Supabase never called', async () => {
    const { svc, auth } = setup(
      natives({ google: jest.fn(() => Promise.reject(new AuthError('cancelled'))) }),
    );
    await expect(svc.signInWithGoogle()).rejects.toMatchObject({ code: 'cancelled' });
    expect(auth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('Google: ID token → signInWithIdToken; hidden when not configured', async () => {
    const { svc, auth } = setup();
    await svc.signInWithGoogle();
    expect(auth.signInWithIdToken).toHaveBeenCalledWith({
      provider: 'google',
      token: 'google-id-token',
    });
    const off = setup(natives({ googleAvailable: () => false }));
    expect(off.svc.isGoogleAvailable()).toBe(false);
    await expect(off.svc.signInWithGoogle()).rejects.toMatchObject({ code: 'notConfigured' });
  });

  it('Apple: hashed nonce to Apple, raw nonce to Supabase', async () => {
    const { svc, auth, natives: n } = setup();
    await svc.signInWithApple();
    expect(n.apple).toHaveBeenCalledWith('hashed-nonce');
    expect(auth.signInWithIdToken).toHaveBeenCalledWith({
      provider: 'apple',
      token: 'apple-id-token',
      nonce: 'raw-nonce',
    });
    const off = setup(natives({ appleAvailable: async () => false }));
    expect(await off.svc.isAppleAvailable()).toBe(false);
    await expect(off.svc.signInWithApple()).rejects.toMatchObject({ code: 'notConfigured' });
  });

  it('password recovery: reset link, then updatePassword', async () => {
    const { svc, auth } = setup();
    await svc.sendPasswordReset('pilote@exemple.fr');
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('pilote@exemple.fr', {
      redirectTo: 'chronokart://account/reset',
    });
    expect(await svc.handleDeepLink('chronokart://account/reset?code=rc1')).toBe('recovery');
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('rc1');
    expect(svc.inRecovery()).toBe(true);
    await svc.updatePassword('newpass123');
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'newpass123' });
    expect(svc.inRecovery()).toBe(false);
  });

  it('changing the password from the account: reauthenticate, then updateUser with the nonce', async () => {
    const { svc, auth } = setup();
    await svc.signInWithEmail('pilote@exemple.fr', 'abc12345');
    await svc.reauthenticate();
    expect(auth.reauthenticate).toHaveBeenCalledTimes(1);
    await svc.updatePassword('newpass123', '123456');
    expect(auth.updateUser).toHaveBeenLastCalledWith({ password: 'newpass123', nonce: '123456' });
  });

  it('a wrong or expired code, or a missing reauthentication, gets its own message', async () => {
    const { svc, auth } = setup();
    await svc.signInWithEmail('pilote@exemple.fr', 'abc12345');
    auth.updateUser.mockReturnValueOnce(
      Promise.resolve({
        data: { user: null },
        error: { code: 'reauthentication_not_valid', message: 'x' },
      }) as never,
    );
    await expect(svc.updatePassword('newpass123', '000000')).rejects.toMatchObject({
      code: 'invalidCode',
    });
    auth.updateUser.mockReturnValueOnce(
      Promise.resolve({
        data: { user: null },
        error: { code: 'reauthentication_needed', message: 'x' },
      }) as never,
    );
    await expect(svc.updatePassword('newpass123')).rejects.toMatchObject({
      code: 'reauthRequired',
    });
    auth.reauthenticate.mockReturnValueOnce(
      Promise.resolve({ data: null, error: { status: 429, message: 'rate' } }) as never,
    );
    await expect(svc.reauthenticate()).rejects.toMatchObject({ code: 'rateLimited' });
  });

  it('deep links: PKCE code, errors and unrelated URLs', async () => {
    const { svc, auth } = setup();
    expect(await svc.handleDeepLink('chronokart://account/callback?code=abc')).toBe('signedIn');
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('abc');
    expect(await svc.handleDeepLink('chronokart://simulator?autostart=1')).toBe('ignored');
    expect(await svc.handleDeepLink('chronokart://account/callback')).toBe('ignored');
    await expect(
      svc.handleDeepLink(
        'chronokart://account/callback#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid',
      ),
    ).rejects.toMatchObject({ code: 'linkInvalid' });
  });

  // ---- SECURITY.md A1: a booby-trapped link must never sign the victim into another account
  it('A1: tokens in a link are never accepted (no setSession, no verifyOtp)', async () => {
    const { svc, auth } = setup();
    for (const url of [
      'chronokart://account/callback#access_token=evil&refresh_token=evil&type=signup',
      'chronokart://account/callback?access_token=evil&refresh_token=evil',
      'chronokart://account/reset?token_hash=th&type=recovery',
    ]) {
      expect(await svc.handleDeepLink(url)).toBe('ignored');
    }
    expect(auth.setSession).not.toHaveBeenCalled();
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(svc.getState().status).not.toBe('signedIn');
  });

  it('A1: a code that this phone never asked for fails (no stored verifier) and signs nobody in', async () => {
    const { svc, auth } = setup();
    auth.exchangeCodeForSession.mockReturnValueOnce(
      Promise.resolve({
        data: { user: null, session: null },
        error: {
          name: 'AuthPKCECodeVerifierMissingError',
          message: 'PKCE code verifier not found in storage.',
        },
      }) as never,
    );
    await expect(
      svc.handleDeepLink('chronokart://account/callback?code=evil'),
    ).rejects.toMatchObject({
      code: 'linkInvalid',
    });
    expect(svc.getState().status).not.toBe('signedIn');
  });

  it('A1: with another account open, a link this phone did not ask for waits for confirmation', async () => {
    const { svc, auth } = setup();
    await svc.signInWithEmail('pilote@exemple.fr', 'abc12345');
    expect(await svc.handleDeepLink('chronokart://account/callback?code=c1')).toBe('confirm');
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(svc.hasPendingLink()).toBe(true);
    svc.dismissPendingLink();
    expect(svc.hasPendingLink()).toBe(false);
    expect(await svc.confirmPendingLink()).toBe('ignored');
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();

    expect(await svc.handleDeepLink('chronokart://account/callback?code=c2')).toBe('confirm');
    expect(await svc.confirmPendingLink()).toBe('signedIn');
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('c2');
  });

  it('A1: no confirmation when this phone itself asked for the link while signed in', async () => {
    const { svc, auth } = setup();
    await svc.signInWithEmail('pilote@exemple.fr', 'abc12345');
    await svc.sendPasswordReset('pilote@exemple.fr');
    expect(await svc.handleDeepLink('chronokart://account/reset?code=r1')).toBe('recovery');
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('r1');
    // the request is used up: the next unsolicited link asks again
    expect(await svc.handleDeepLink('chronokart://account/callback?code=r2')).toBe('confirm');
  });

  it('magic link asks Supabase to come back to the app', async () => {
    const { svc, auth } = setup();
    await svc.sendMagicLink('pilote@exemple.fr');
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'pilote@exemple.fr',
      options: { emailRedirectTo: 'chronokart://account/callback', shouldCreateUser: true },
    });
  });

  it('deleteAccount: Edge Function, local sign-out, sync state wiped', async () => {
    const { svc, invoke, rpc, auth, onAccountDeleted, natives: n } = setup();
    await svc.signInWithEmail('pilote@exemple.fr', 'abc12345');
    await svc.deleteAccount();
    expect(invoke).toHaveBeenCalledWith('delete-account', { body: { confirm: true } });
    expect(rpc).not.toHaveBeenCalled();
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(n.googleSignOut).toHaveBeenCalled();
    expect(onAccountDeleted).toHaveBeenCalled();
    expect(svc.getState()).toEqual({ status: 'signedOut' });
  });

  it('deleteAccount failure keeps the session', async () => {
    const { svc, invoke, auth, onAccountDeleted } = setup();
    await svc.signInWithEmail('pilote@exemple.fr', 'abc12345');
    invoke.mockImplementationOnce(() =>
      Promise.resolve({
        data: null,
        error: {
          name: 'FunctionsFetchError',
          message: 'Failed to send a request to the Edge Function',
        },
      } as never),
    );
    await expect(svc.deleteAccount()).rejects.toMatchObject({ code: 'network' });
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(onAccountDeleted).not.toHaveBeenCalled();
    expect(svc.getState().status).toBe('signedIn');
  });

  it('deleteAccount falls back to the RPC when the function is not deployed (404)', async () => {
    const { svc, invoke, rpc, auth } = setup();
    await svc.signInWithEmail('pilote@exemple.fr', 'abc12345');
    invoke.mockImplementationOnce(() =>
      Promise.resolve({
        data: null,
        error: { name: 'FunctionsHttpError', context: { status: 404 } },
      } as never),
    );
    await svc.deleteAccount();
    expect(rpc).toHaveBeenCalledWith('delete_my_account');
    expect(auth.signOut).toHaveBeenCalled();
  });

  it('deleteAccount: a refusal of the function (500 verification_failed) keeps the session', async () => {
    const { svc, invoke, auth } = setup();
    await svc.signInWithEmail('pilote@exemple.fr', 'abc12345');
    invoke.mockImplementationOnce(() =>
      Promise.resolve({
        data: null,
        error: { name: 'FunctionsHttpError', context: { status: 500 } },
      } as never),
    );
    await expect(svc.deleteAccount()).rejects.toMatchObject({ code: 'unknown' });
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('clearPending returns to signedOut', async () => {
    const { svc } = setup();
    await svc.signUpWithEmail('a@b.fr', 'abc12345');
    svc.clearPending();
    expect(svc.getState()).toEqual({ status: 'signedOut' });
  });
});

describe('helpers', () => {
  it('linkParams reads query and fragment', () => {
    expect(linkParams('chronokart://account/callback?a=1&b=x%20y#c=3&d=a+b')).toEqual({
      a: '1',
      b: 'x y',
      c: '3',
      d: 'a b',
    });
  });

  it('toAuthUser keeps known providers', () => {
    const u = toAuthUser(
      user({
        email_confirmed_at: null,
        app_metadata: { provider: 'google', providers: ['google', 'apple', 'github'] },
      }) as never,
    );
    expect(u.providers).toEqual(['google', 'apple']);
    expect(u.emailVerified).toBe(false);
  });
});
