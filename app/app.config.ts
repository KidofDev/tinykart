/**
 * Dynamic layer over app.json: only what depends on environment variables.
 * Values are PUBLIC client identifiers (never secrets) — see docs/AUTH_SETUP.md.
 */
import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const iosUrlScheme = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME;
  const plugins = [...(config.plugins ?? [])];
  // Google Sign-In: the iOS URL scheme (reversed iOS client ID) is required by the plugin.
  // Without it the app still builds; the Google button is hidden on iOS (see AuthService).
  if (iosUrlScheme) {
    plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme }]);
  }
  plugins.push('expo-apple-authentication');
  return {
    ...config,
    name: config.name ?? 'Chrono Karting',
    slug: config.slug ?? 'chrono-karting',
    ios: { ...config.ios, usesAppleSignIn: true },
    plugins,
  } as ExpoConfig;
};
