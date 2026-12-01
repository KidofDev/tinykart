/**
 * CONTRACT — design system surface consumed by feature screens. Owned by the lead;
 * implemented by the `design` agent in app/src/design/ and re-exported from ./index.ts.
 * Feature code imports ONLY from '@/design', never hard-codes colours or font sizes.
 */
export type ColorScheme = 'light' | 'dark';

export interface ThemeColors {
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textDim: string;
  accent: string;
  onAccent: string;
  /** delta / feedback */
  faster: string;
  slower: string;
  personalBest: string;
  warning: string;
  danger: string;
  /** signal quality */
  signalGood: string;
  signalFair: string;
  signalPoor: string;
  /** speed gradient for maps & charts, slow → fast (>= 5 stops) */
  speedScale: readonly string[];
}

export interface Theme {
  scheme: ColorScheme;
  colors: ThemeColors;
  /** 4-pt grid */
  space: (n: number) => number;
  radius: { xs: number; sm: number; md: number; lg: number; pill: number };
  /** font families; numbers always use tabular figures */
  fonts: { text: string; numeric: string; display: string };
  /** minimum touch target (44) */
  hitSlop: number;
}
