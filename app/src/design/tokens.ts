/**
 * Design tokens — Chrono Karting.
 *
 * Accent « Cyan chrono » : continuity with the legacy icon's hand, cold and technical,
 * far from orange and red (red / green stay reserved for slower / faster).
 * All text pairs are checked AA in `__tests__/tokens.test.ts` (see README for the table).
 */
import type { ThemeColors } from './contract';
import { motionDurations } from './motion/durations';

/** Colours beyond the contract, used by design components. */
export interface DesignColors extends ThemeColors {
  /** pressed / hovered overlay on surfaces */
  pressed: string;
  /** dimmed backdrop behind sheets */
  scrim: string;
  /** large-text-only dim colour (≥ 3:1), e.g. units next to big numbers */
  textFaint: string;
  /** accent used as a fill behind small text is `accent`; `accentSoft` is a low-alpha tint */
  accentSoft: string;
  /** colours of sectors in charts & maps (colour-blind-safe, Okabe-Ito based) */
  sectors: readonly string[];
}

/** Speed ramps slow → fast (blue → yellow). Luminance increases strictly at every stop, also
 *  under simulated protanopia / deuteranopia / tritanopia, so the order stays readable for
 *  colour-blind drivers; every stop is ≥ 3:1 against its theme background (tokens.test.ts). */
export const speedScaleDark = [
  '#5A6CE0',
  '#3C8EE0',
  '#1FB0C8',
  '#2FC98E',
  '#8FDC45',
  '#E6E33A',
  '#FFF6B0',
] as const;
export const speedScaleLight = [
  '#3A2D96',
  '#2A4CAE',
  '#0D6AA3',
  '#08806E',
  '#3B8A24',
  '#7A8C00',
  '#A58A00',
] as const;

export const darkColors: DesignColors = {
  bg: '#0B0D10',
  surface: '#14181D',
  surfaceAlt: '#1C2229',
  border: '#2A323C',
  text: '#F3F5F7',
  textDim: '#9DA8B4',
  textFaint: '#6C7782',
  accent: '#3CC8F4',
  onAccent: '#03141B',
  accentSoft: '#3CC8F429',
  faster: '#34D399',
  slower: '#FF6B5E',
  personalBest: '#C29BFF',
  warning: '#FFC44D',
  danger: '#FF7070',
  signalGood: '#34D399',
  signalFair: '#FFC44D',
  signalPoor: '#FF7070',
  speedScale: speedScaleDark,
  pressed: '#FFFFFF14',
  scrim: '#000000B3',
  sectors: ['#56B4E9', '#F0E442', '#E08CC0', '#2BC4A0', '#B9A7FF', '#E8EAED'],
};

export const lightColors: DesignColors = {
  bg: '#F4F6F9',
  surface: '#FFFFFF',
  surfaceAlt: '#E9EDF2',
  border: '#D3DAE2',
  text: '#0B0D10',
  textDim: '#525C67',
  textFaint: '#7A848F',
  accent: '#006C99',
  onAccent: '#FFFFFF',
  accentSoft: '#006C991F',
  faster: '#08713F',
  slower: '#C2261D',
  personalBest: '#6A3BD0',
  warning: '#8A5300',
  danger: '#B3261E',
  signalGood: '#08713F',
  signalFair: '#8A5300',
  signalPoor: '#B3261E',
  speedScale: speedScaleLight,
  pressed: '#0B0D1014',
  scrim: '#0B0D1099',
  sectors: ['#0072B2', '#7A6A00', '#A8507E', '#007A5A', '#5B47C8', '#4A4F57'],
};

/**
 * Live screen palette: always dark (instrument mode, max contrast, OLED-friendly) whatever the
 * theme. The background blends neutral → faster / slower; white text stays ≥ 4.5:1 on all three.
 */
export const liveColors = {
  neutral: '#0B0D10',
  faster: '#0B7140',
  slower: '#A11F1A',
  text: '#FFFFFF',
  textDim: '#E6EBF0',
  personalBest: '#D9C2FF',
  accent: '#8FE3FF',
} as const;

/**
 * Line-crossing flash (Live), drawn behind the white figures: faster than the reference,
 * slower, new best lap, no reference yet. Each keeps white text ≥ 3:1 (large text) at full
 * strength, and the flash peaks below full opacity over the dark background.
 */
export const liveFlashColors = {
  faster: '#138A4E',
  slower: '#C62A22',
  best: '#7446D6',
  neutral: '#1C7EA8',
} as const;

export type LiveFlashTone = keyof typeof liveFlashColors;

/** 4-pt grid. `space(4)` = 16. */
export const GRID = 4;
export const space = (n: number): number => n * GRID;

export const radius = { sm: 6, md: 12, lg: 20, pill: 999 } as const;

/** Minimum touch target (pt). */
export const HIT = 44;

/**
 * Component durations (ms). `fast`, `base` and `slow` are the motion durations (150 / 250 /
 * 400, see ./motion) under their historical names; `standard` and `emphasis` are aliases.
 * Under Reduce Motion, movement becomes a fade or nothing (`useMotion().reduced`).
 */
export const durations = {
  instant: 0,
  fast: motionDurations.fast,
  base: motionDurations.standard,
  standard: motionDurations.standard,
  slow: motionDurations.emphasis,
  emphasis: motionDurations.emphasis,
  /** Live background colour blend */
  live: 450,
} as const;

/** Platform-agnostic elevation recipes (iOS shadow + Android elevation). */
export const elevation = {
  0: {},
  1: {
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  2: {
    shadowColor: '#000',
    shadowOpacity: 0.24,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  3: {
    shadowColor: '#000',
    shadowOpacity: 0.32,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
} as const;
export type Elevation = keyof typeof elevation;

/** Font family names as registered by `useDesignFonts()`. */
export const fontFamilies = {
  text: 'Inter_400Regular',
  textMedium: 'Inter_500Medium',
  textSemiBold: 'Inter_600SemiBold',
  textBold: 'Inter_700Bold',
  numeric: 'BarlowCondensed_600SemiBold',
  numericBold: 'BarlowCondensed_700Bold',
  display: 'BarlowCondensed_700Bold',
  mono: 'JetBrainsMono_500Medium',
} as const;

export type TypeVariant =
  'display' | 'title' | 'headline' | 'body' | 'bodyStrong' | 'label' | 'caption' | 'mono';
export type NumericVariant = 'numericXL' | 'numericL' | 'numericM' | 'numericS';

export interface TypeStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
  textTransform?: 'uppercase' | 'none';
  /** cap for system text scaling (Dynamic Type / font scale) */
  maxFontSizeMultiplier: number;
}

/** Type scale (pt). Text in Inter, titles and numbers in Barlow Condensed (tabular figures). */
export const typography: Record<TypeVariant | NumericVariant, TypeStyle> = {
  display: {
    fontFamily: fontFamilies.display,
    fontSize: 36,
    lineHeight: 40,
    letterSpacing: 0.2,
    maxFontSizeMultiplier: 1.4,
  },
  title: {
    fontFamily: fontFamilies.textBold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.2,
    maxFontSizeMultiplier: 1.6,
  },
  headline: {
    fontFamily: fontFamilies.textSemiBold,
    fontSize: 17,
    lineHeight: 22,
    maxFontSizeMultiplier: 1.8,
  },
  body: { fontFamily: fontFamilies.text, fontSize: 16, lineHeight: 22, maxFontSizeMultiplier: 2 },
  bodyStrong: {
    fontFamily: fontFamilies.textSemiBold,
    fontSize: 16,
    lineHeight: 22,
    maxFontSizeMultiplier: 2,
  },
  label: {
    fontFamily: fontFamilies.textSemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    maxFontSizeMultiplier: 1.8,
  },
  caption: {
    fontFamily: fontFamilies.text,
    fontSize: 13,
    lineHeight: 18,
    maxFontSizeMultiplier: 1.8,
  },
  mono: {
    fontFamily: fontFamilies.mono,
    fontSize: 13,
    lineHeight: 18,
    maxFontSizeMultiplier: 1.6,
  },
  numericXL: {
    fontFamily: fontFamilies.numericBold,
    fontSize: 112,
    lineHeight: 116,
    letterSpacing: -1,
    maxFontSizeMultiplier: 1,
  },
  numericL: {
    fontFamily: fontFamilies.numeric,
    fontSize: 56,
    lineHeight: 60,
    letterSpacing: -0.5,
    maxFontSizeMultiplier: 1.15,
  },
  numericM: {
    fontFamily: fontFamilies.numeric,
    fontSize: 32,
    lineHeight: 36,
    maxFontSizeMultiplier: 1.3,
  },
  numericS: {
    fontFamily: fontFamilies.numeric,
    fontSize: 20,
    lineHeight: 24,
    maxFontSizeMultiplier: 1.5,
  },
};
