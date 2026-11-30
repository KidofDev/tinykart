/**
 * Root providers: settings hydration (SQLite), theme preference, language, splash screen.
 * Children render only once settings are loaded so every screen sees the real preferences.
 */
import { useCallback, useEffect, type ReactNode } from 'react';
import { SplashScreen } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import i18n, { deviceLanguage } from '@/i18n';
import { ThemeProvider, ToastProvider, useDesignFonts, type ThemePreference } from '@/design';
import { getServices } from '@/services/registry';
import { useSettingsStore, type LanguagePref } from '@/stores/settings';

void SplashScreen.preventAutoHideAsync().catch(() => {});

export function resolveLanguage(pref: LanguagePref): 'fr' | 'en' {
  return pref === 'system' ? deviceLanguage() : pref;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const hydrated = useSettingsStore((s) => s.hydrated);
  const theme = useSettingsStore((s) => s.settings.theme);
  const language = useSettingsStore((s) => s.settings.language);
  // system fonts are a safe fallback: an error must not block the app
  const [fontsLoaded, fontError] = useDesignFonts();
  const ready = hydrated && (fontsLoaded || fontError != null);

  useEffect(() => {
    void useSettingsStore.getState().hydrate(getServices().repos.settings);
  }, []);

  useEffect(() => {
    const lng = resolveLanguage(language);
    if (i18n.language !== lng) void i18n.changeLanguage(lng);
  }, [language]);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  const onPreferenceChange = useCallback((p: ThemePreference) => {
    void useSettingsStore.getState().update(getServices().repos.settings, { theme: p });
  }, []);

  if (!ready) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider preference={theme} onPreferenceChange={onPreferenceChange}>
        <ToastProvider>{children}</ToastProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
