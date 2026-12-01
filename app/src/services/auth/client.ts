/**
 * The one Supabase client of the app, created only when the build carries the PUBLIC project URL
 * and publishable key (EXPO_PUBLIC_*). Never the service_role key: it must not exist on a device.
 * Expo inlines `process.env.EXPO_PUBLIC_*` at build time, so each one is read literally.
 */
import { createClient, processLock, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';

import { createChunkedStorage } from './secureStorage';

export interface AuthEnv {
  url: string;
  key: string;
  googleWebClientId: string;
  googleIosClientId: string;
}

export function readAuthEnv(): AuthEnv {
  return {
    url: (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim(),
    // legacy `anon` key still accepted until its announced deprecation
    key: (
      process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
      ''
    ).trim(),
    googleWebClientId: (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '').trim(),
    googleIosClientId: (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '').trim(),
  };
}

export function isBackendConfigured(env: AuthEnv = readAuthEnv()): boolean {
  return /^https:\/\/\S+$/.test(env.url) && env.key.length > 0;
}

let client: SupabaseClient | null | undefined;

/** null when the backend is not configured in this build. */
export function getSupabaseClient(): SupabaseClient | null {
  if (client !== undefined) return client;
  const env = readAuthEnv();
  if (!isBackendConfigured(env)) {
    client = null;
    return client;
  }
  client = createClient(env.url, env.key, {
    auth: {
      storage: createChunkedStorage({
        getItemAsync: (k) => SecureStore.getItemAsync(k),
        setItemAsync: (k, v) =>
          SecureStore.setItemAsync(k, v, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }),
        deleteItemAsync: (k) => SecureStore.deleteItemAsync(k),
      }),
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      // e-mail links carry a `code` that only THIS device can exchange (its stored verifier): a
      // booby-trapped link cannot sign the victim into someone else's account (SECURITY.md A1)
      flowType: 'pkce',
      lock: processLock,
    },
  });
  return client;
}
