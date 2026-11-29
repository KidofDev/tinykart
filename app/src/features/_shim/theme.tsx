/**
 * TEMPORARY shim of the design system theme (see .team/briefs/app.md).
 * The lead replaces imports of `@/features/_shim` by `@/design` at merge time.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import type { ColorScheme, Theme, ThemeColors } from '@/design';

export type ThemePreference = 'system' | 'dark' | 'light';

const dark: ThemeColors = {
  bg: '#0B0D10',
  surface: '#15181D',
  surfaceAlt: '#1D2128',
  border: '#2A2F38',
  text: '#F3F4F6',
  textDim: '#9CA3AF',
  accent: '#2EC4B6',
  onAccent: '#05201D',
  faster: '#22C55E',
  slower: '#EF4444',
  personalBest: '#A855F7',
  warning: '#F59E0B',
  danger: '#F87171',
  signalGood: '#22C55E',
  signalFair: '#F59E0B',
  signalPoor: '#EF4444',
  speedScale: ['#3B82F6', '#06B6D4', '#22C55E', '#EAB308', '#F97316', '#EF4444'],
};

const light: ThemeColors = {
  ...dark,
  bg: '#F7F8FA',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF0F3',
  border: '#D6DAE0',
  text: '#0B0D10',
  textDim: '#4B5563',
  accent: '#0F8F84',
  onAccent: '#FFFFFF',
  faster: '#15803D',
  slower: '#B91C1C',
  personalBest: '#7E22CE',
};

export function makeTheme(scheme: ColorScheme): Theme {
  return {
    scheme,
    colors: scheme === 'dark' ? dark : light,
    space: (n: number) => n * 4,
    radius: { sm: 6, md: 12, lg: 20, pill: 999 },
    fonts: { text: 'System', numeric: 'System', display: 'System' },
    hitSlop: 44,
  };
}

interface ThemeCtx {
  theme: Theme;
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
}

const Ctx = createContext<ThemeCtx | null>(null);

export function ThemeProvider({
  initialPreference = 'system',
  onPreferenceChange,
  children,
}: {
  initialPreference?: ThemePreference;
  onPreferenceChange?: (p: ThemePreference) => void;
  children: ReactNode;
}) {
  const system = useColorScheme();
  const [preference, setPref] = useState<ThemePreference>(initialPreference);
  const scheme: ColorScheme =
    preference === 'system' ? (system === 'light' ? 'light' : 'dark') : preference;
  const value = useMemo<ThemeCtx>(
    () => ({
      theme: makeTheme(scheme),
      preference,
      setPreference: (p) => {
        setPref(p);
        onPreferenceChange?.(p);
      },
    }),
    [scheme, preference, onPreferenceChange],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const fallback: ThemeCtx = {
  theme: makeTheme('dark'),
  preference: 'dark',
  setPreference: () => {},
};

export function useTheme(): Theme {
  return (useContext(Ctx) ?? fallback).theme;
}

export function useThemePreference(): {
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
} {
  const c = useContext(Ctx) ?? fallback;
  return { preference: c.preference, setPreference: c.setPreference };
}
