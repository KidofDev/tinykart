/**
 * Root providers: settings hydration (SQLite), theme preference, language, splash screen.
 * Children render only once settings are loaded so every screen sees the real preferences.
 */
import { useCallback, useEffect, type ReactNode } from 'react';
import { SplashScreen } from 'expo-router';

import i18n, { deviceLanguage } from '@/i18n';
import { ThemeProvider, type ThemePreference } from '@/features/_shim';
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

  useEffect(() => {
    void useSettingsStore.getState().hydrate(getServices().repos.settings);
  }, []);

  useEffect(() => {
    const lng = resolveLanguage(language);
    if (i18n.language !== lng) void i18n.changeLanguage(lng);
  }, [language]);

  useEffect(() => {
    if (hydrated) void SplashScreen.hideAsync().catch(() => {});
  }, [hydrated]);

  const onPreferenceChange = useCallback((p: ThemePreference) => {
    void useSettingsStore.getState().update(getServices().repos.settings, { theme: p });
  }, []);

  if (!hydrated) return null;
  return (
    <ThemeProvider initialPreference={theme} onPreferenceChange={onPreferenceChange}>
      {children}
    </ThemeProvider>
  );
}
