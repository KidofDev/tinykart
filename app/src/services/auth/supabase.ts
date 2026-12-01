/**
 * AuthService over Supabase Auth: e-mail + password (verified address), magic link, password
 * recovery through a deep link, native Google and Apple sheets → `signInWithIdToken`.
 * Every failure is converted to `AuthError(code)`.
 */
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { AppState, type AppStateStatus } from 'react-native';

import {
  AuthError,
  type AuthProvider,
  type AuthService,
  type AuthState,
  type AuthUser,
} from '@/services/contracts';

import { toAuthError } from './errors';
import type { NativeSignIn } from './native';

/** Deep links the e-mails bring back to (must be in Supabase "Redirect URLs"). */
export const AUTH_REDIRECT = 'chronokart://account/callback';
export const RESET_REDIRECT = 'chronokart://account/reset';

export interface SupabaseAuthDeps {
  client: SupabaseClient;
  natives: NativeSignIn;
  createNonce: () => Promise<{ raw: string; hashed: string }>;
  /** wipes the local sync state after the account is deleted */
  onAccountDeleted?: () => Promise<void>;
  /** tests: disable the AppState-driven token refresh */
  appState?: { addEventListener: typeof AppState.addEventListener } | null;
}

export interface SupabaseAuthService extends AuthService {
  isGoogleAvailable(): boolean;
  /** true after a recovery link: the "new password" screen must be shown */
  inRecovery(): boolean;
  /** "Use another address" on the check-your-inbox screen */
  clearPending(): void;
  /** Applies the link that was waiting for the user's confirmation (another account is open). */
  confirmPendingLink(): Promise<'signedIn' | 'recovery' | 'ignored'>;
  dismissPendingLink(): void;
  hasPendingLink(): boolean;
}

const PROVIDERS: AuthProvider[] = ['email', 'google', 'apple'];

export function toAuthUser(u: User): AuthUser {
  const raw = (u.app_metadata?.providers as string[] | undefined) ?? [
    String(u.app_metadata?.provider ?? 'email'),
  ];
  const providers = raw.filter((p): p is AuthProvider => PROVIDERS.includes(p as AuthProvider));
  const created = Date.parse(u.created_at);
  return {
    id: u.id,
    email: u.email ?? null,
    emailVerified: !!u.email_confirmed_at,
    providers: providers.length ? providers : ['email'],
    createdAt: Number.isFinite(created) ? created : 0,
  };
}

/** Query + fragment parameters of a deep link (`chronokart://account/callback?x=1#y=2`). */
export function linkParams(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const add = (part: string | undefined) => {
    if (!part) return;
    for (const kv of part.split('&')) {
      if (!kv) continue;
      const i = kv.indexOf('=');
      const k = decodeURIComponent((i < 0 ? kv : kv.slice(0, i)).replace(/\+/g, ' '));
      const v = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '));
      out[k] = v;
    }
  };
  const hash = url.indexOf('#');
  const beforeHash = hash < 0 ? url : url.slice(0, hash);
  const q = beforeHash.indexOf('?');
  add(q < 0 ? undefined : beforeHash.slice(q + 1));
  add(hash < 0 ? undefined : url.slice(hash + 1));
  return out;
}

export function createSupabaseAuthService(deps: SupabaseAuthDeps): SupabaseAuthService {
  const { client, natives } = deps;
  const auth = client.auth;
  let state: AuthState = { status: 'loading' };
  let pendingEmail: string | null = null;
  let recovery = false;
  const listeners = new Set<(s: AuthState) => void>();

  function set(next: AuthState) {
    state = next;
    for (const l of listeners) l(state);
  }

  function fromSession(session: Session | null) {
    if (session?.user) {
      pendingEmail = null;
      set({ status: 'signedIn', user: toAuthUser(session.user) });
    } else if (pendingEmail) {
      set({ status: 'pendingVerification', email: pendingEmail });
    } else {
      set({ status: 'signedOut' });
    }
  }

  auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') recovery = true;
    if (event === 'SIGNED_OUT') recovery = false;
    fromSession(session);
  });

  // Tokens refresh only while the app is in the foreground (supabase-js guidance for RN).
  const appState = deps.appState === undefined ? AppState : deps.appState;
  if (appState) {
    appState.addEventListener('change', (s: AppStateStatus) => {
      if (s === 'active') void auth.startAutoRefresh();
      else void auth.stopAutoRefresh();
    });
  }

  /** Unwraps a supabase-js `{ data, error }` response (success branch typed `error: null`). */
  async function run<R extends { data: unknown; error: unknown }>(
    p: PromiseLike<R>,
  ): Promise<Extract<R, { error: null }>['data']> {
    let res: R;
    try {
      res = await p;
    } catch (e) {
      throw toAuthError(e);
    }
    if (res.error) throw toAuthError(res.error);
    return res.data as Extract<R, { error: null }>['data'];
  }

  const signedIn = (user: User | null | undefined): AuthUser => {
    if (!user) throw new AuthError('unknown', 'no user in the response');
    const u = toAuthUser(user);
    pendingEmail = null;
    set({ status: 'signedIn', user: u });
    return u;
  };

  const clean = (email: string) => email.trim().toLowerCase();

  /** true while this phone has asked for an e-mail link (sign-up, magic link, reset, resend) */
  let expectingLink = false;
  /** a link received while another account is open, waiting for the user's decision */
  let pendingLink: string | null = null;

  async function processLink(url: string, code: string): Promise<'signedIn' | 'recovery'> {
    const isReset = /account\/reset/i.test(url);
    const data = await run(auth.exchangeCodeForSession(code));
    expectingLink = false;
    signedIn(data.user);
    if (isReset) {
      recovery = true;
      return 'recovery';
    }
    return 'signedIn';
  }

  const svc: SupabaseAuthService = {
    configured: true,
    getState: () => state,
    onChange(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    isGoogleAvailable: () => natives.googleAvailable(),
    inRecovery: () => recovery,
    clearPending() {
      pendingEmail = null;
      if (state.status === 'pendingVerification') set({ status: 'signedOut' });
    },

    async signUpWithEmail(email, password) {
      const data = await run(
        auth.signUp({
          email: clean(email),
          password,
          options: { emailRedirectTo: AUTH_REDIRECT },
        }),
      );
      // With confirmations on, an existing address gets an obfuscated user without identities.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new AuthError('emailTaken');
      }
      if (data.session) {
        signedIn(data.session.user);
        return { needsVerification: false };
      }
      pendingEmail = clean(email);
      expectingLink = true;
      set({ status: 'pendingVerification', email: pendingEmail });
      return { needsVerification: true };
    },

    async signInWithEmail(email, password) {
      const data = await run(auth.signInWithPassword({ email: clean(email), password }));
      return signedIn(data.user);
    },

    async sendMagicLink(email) {
      expectingLink = true;
      await run(
        auth.signInWithOtp({
          email: clean(email),
          options: { emailRedirectTo: AUTH_REDIRECT, shouldCreateUser: true },
        }),
      );
    },

    async resendVerification(email) {
      expectingLink = true;
      await run(
        auth.resend({
          type: 'signup',
          email: clean(email),
          options: { emailRedirectTo: AUTH_REDIRECT },
        }),
      );
    },

    async sendPasswordReset(email) {
      expectingLink = true;
      await run(auth.resetPasswordForEmail(clean(email), { redirectTo: RESET_REDIRECT }));
    },

    async reauthenticate() {
      await run(auth.reauthenticate());
    },

    async updatePassword(password, nonce) {
      const data = await run(auth.updateUser(nonce ? { password, nonce } : { password }));
      recovery = false;
      if (data.user) signedIn(data.user);
    },

    async signInWithGoogle() {
      if (!natives.googleAvailable()) throw new AuthError('notConfigured');
      const token = await natives.google();
      const data = await run(auth.signInWithIdToken({ provider: 'google', token }));
      return signedIn(data.user);
    },

    async signInWithApple() {
      if (!(await natives.appleAvailable())) throw new AuthError('notConfigured');
      const nonce = await deps.createNonce();
      const token = await natives.apple(nonce.hashed);
      const data = await run(
        auth.signInWithIdToken({ provider: 'apple', token, nonce: nonce.raw }),
      );
      return signedIn(data.user);
    },

    isAppleAvailable: () => natives.appleAvailable(),

    async handleDeepLink(url) {
      if (!/^chronokart:\/\/(\/)?account\//i.test(url)) return 'ignored';
      const p = linkParams(url);
      if (p.error || p.error_code || p.error_description) {
        throw toAuthError({ code: p.error_code ?? p.error, message: p.error_description ?? '' });
      }
      // Only a PKCE `code` is exchanged: it works solely with the verifier stored by the request made
      // on this phone. `access_token` / `refresh_token` / `token_hash` in a link are ignored: a link
      // carrying them would sign the user into whatever account the sender chose (login CSRF).
      if (!p.code) return 'ignored';
      // An account is open and this phone did not ask for a link: the user decides first.
      if (state.status === 'signedIn' && !expectingLink) {
        pendingLink = url;
        return 'confirm';
      }
      return processLink(url, p.code);
    },

    async confirmPendingLink() {
      const url = pendingLink;
      pendingLink = null;
      if (!url) return 'ignored';
      return processLink(url, linkParams(url).code ?? '');
    },

    dismissPendingLink() {
      pendingLink = null;
    },

    hasPendingLink: () => pendingLink != null,

    async signOut() {
      pendingEmail = null;
      recovery = false;
      try {
        await auth.signOut({ scope: 'local' });
      } catch {
        // tokens are wiped locally even when the server cannot be reached
      }
      await natives.googleSignOut();
      set({ status: 'signedOut' });
    },

    async deleteAccount() {
      // Edge Function `delete-account`: empties Storage through its API, deletes the user, then
      // verifies that nothing remains. Older projects without the function fall back to the RPC.
      let res: { error: unknown };
      try {
        res = await client.functions.invoke('delete-account', { body: { confirm: true } });
      } catch (e) {
        throw toAuthError(e);
      }
      if (res.error) {
        const status = (res.error as { context?: { status?: number } }).context?.status;
        if (status === 404) await run(client.rpc('delete_my_account'));
        else throw toAuthError(res.error);
      }
      await svc.signOut();
      await deps.onAccountDeleted?.();
    },
  };
  return svc;
}
