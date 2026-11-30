/**
 * Native sign-in sheets (no browser): Google Sign-In v17 and Sign in with Apple.
 * The native modules are imported lazily, at the first tap, so a build without Google / Apple
 * configured (and every Jest test) never loads them.
 */
import { Platform } from 'react-native';

import { AuthError } from '@/services/contracts';

import { toAuthError } from './errors';

export interface NativeSignIn {
  /** Google client IDs present for this platform */
  googleAvailable(): boolean;
  /** Opens the Google account sheet, returns the ID token (audience = web client ID). */
  google(): Promise<string>;
  googleSignOut(): Promise<void>;
  appleAvailable(): Promise<boolean>;
  /** Opens the Apple sheet with SHA-256(nonce), returns the identity token. */
  apple(hashedNonce: string): Promise<string>;
}

export interface GoogleConfig {
  webClientId: string;
  iosClientId: string;
}

export function createNativeSignIn(cfg: GoogleConfig): NativeSignIn {
  let configured = false;
  return {
    googleAvailable() {
      if (!cfg.webClientId) return false;
      if (Platform.OS === 'ios') return !!cfg.iosClientId;
      return Platform.OS === 'android';
    },
    async google() {
      const mod = await import('@react-native-google-signin/google-signin');
      const { GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes } = mod;
      if (!configured) {
        GoogleSignin.configure(
          cfg.iosClientId
            ? { webClientId: cfg.webClientId, iosClientId: cfg.iosClientId }
            : { webClientId: cfg.webClientId },
        );
        configured = true;
      }
      try {
        if (Platform.OS === 'android') {
          await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        }
        const res = await GoogleSignin.signIn();
        if (!isSuccessResponse(res)) throw new AuthError('cancelled');
        const token = res.data.idToken;
        if (!token) throw new AuthError('unknown', 'Google returned no ID token');
        return token;
      } catch (e) {
        if (isErrorWithCode(e)) {
          if (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS) {
            throw new AuthError('cancelled', e.message);
          }
          if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
            throw new AuthError('playServices', e.message);
          }
        }
        throw toAuthError(e);
      }
    },
    async googleSignOut() {
      if (!configured) return;
      try {
        const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
        await GoogleSignin.signOut();
      } catch {
        // the Google sheet will simply offer the account picker again
      }
    },
    async appleAvailable() {
      if (Platform.OS !== 'ios') return false;
      try {
        const Apple = await import('expo-apple-authentication');
        return await Apple.isAvailableAsync();
      } catch {
        return false;
      }
    },
    async apple(hashedNonce) {
      const Apple = await import('expo-apple-authentication');
      try {
        const cred = await Apple.signInAsync({
          requestedScopes: [
            Apple.AppleAuthenticationScope.EMAIL,
            Apple.AppleAuthenticationScope.FULL_NAME,
          ],
          nonce: hashedNonce,
        });
        if (!cred.identityToken) throw new AuthError('unknown', 'Apple returned no identity token');
        return cred.identityToken;
      } catch (e) {
        throw toAuthError(e);
      }
    },
  };
}

/** Raw nonce for Supabase, its SHA-256 (hex) for Apple. */
export async function createNonce(): Promise<{ raw: string; hashed: string }> {
  const Crypto = await import('expo-crypto');
  const bytes = Crypto.getRandomBytes(32);
  const raw = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, raw);
  return { raw, hashed };
}
