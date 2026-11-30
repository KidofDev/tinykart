import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import type { ColorScheme, Theme } from './contract';
import {
  darkColors,
  durations,
  elevation,
  fontFamilies,
  HIT,
  lightColors,
  radius,
  space,
  typography,
  type DesignColors,
} from './tokens';

export type ThemePreference = 'system' | 'dark' | 'light';

/** Full theme: the contract `Theme` plus the design tokens components need. */
export interface DesignTheme extends Theme {
  colors: DesignColors;
  typography: typeof typography;
  durations: typeof durations;
  elevation: typeof elevation;
  fontFamilies: typeof fontFamilies;
}

export function makeTheme(scheme: ColorScheme): DesignTheme {
  return {
    scheme,
    colors: scheme === 'dark' ? darkColors : lightColors,
    space,
    radius,
    fonts: {
      text: fontFamilies.text,
      numeric: fontFamilies.numeric,
      display: fontFamilies.display,
    },
    hitSlop: HIT,
    typography,
    durations,
    elevation,
    fontFamilies,
  };
}

export const darkTheme = makeTheme('dark');
export const lightTheme = makeTheme('light');

/** Resolves a preference against the OS scheme. Dark is the default when the OS has none. */
export function resolveScheme(
  preference: ThemePreference,
  system: ColorScheme | null | undefined,
): ColorScheme {
  if (preference === 'system') return system === 'light' ? 'light' : 'dark';
  return preference;
}

interface ThemeContextValue {
  theme: DesignTheme;
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export interface ThemeProviderProps {
  children: ReactNode;
  /**
   * Controlled preference: when given it always wins and changes are followed (settings reloaded
   * after "erase all" or a backup restore). `setPreference` then only calls `onPreferenceChange`;
   * the app updates its store, which flows back here.
   */
  preference?: ThemePreference;
  /** Uncontrolled initial preference, read at mount only. Default `'dark'`. */
  initialPreference?: ThemePreference;
  /** Called when the user changes the preference, so the app can persist it. */
  onPreferenceChange?: (p: ThemePreference) => void;
  /** Force a scheme (tests, previews, share-card rendering). Overrides the preference. */
  forceScheme?: ColorScheme;
}

export function ThemeProvider({
  children,
  preference: controlled,
  initialPreference = 'dark',
  onPreferenceChange,
  forceScheme,
}: ThemeProviderProps) {
  const system = useColorScheme();
  const [local, setLocal] = useState<ThemePreference>(initialPreference);
  const isControlled = controlled !== undefined;
  const preference = isControlled ? controlled : local;
  const scheme = forceScheme ?? resolveScheme(preference, system);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme: scheme === 'dark' ? darkTheme : lightTheme,
      preference,
      setPreference: (p) => {
        if (!isControlled) setLocal(p);
        onPreferenceChange?.(p);
      },
    }),
    [scheme, preference, isControlled, onPreferenceChange],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Current theme. Outside a provider, returns the dark theme (the app default). */
export function useTheme(): DesignTheme {
  return useContext(ThemeContext)?.theme ?? darkTheme;
}

/** `[preference, setPreference]` — wire the setter to the settings screen. */
export function useThemePreference(): readonly [ThemePreference, (p: ThemePreference) => void] {
  const ctx = useContext(ThemeContext);
  return [ctx?.preference ?? 'dark', ctx?.setPreference ?? noop] as const;
}

function noop() {}
