/**
 * Design tokens — Chrono Karting, direction « Cockpit » (rules: `.design/DIRECTION.md` and
 * `.design/GUIDE.md`; reference values: `.design/system/tokens.css`).
 *
 * The signature is the segmented gauge on flat panels, not the colour: no halo, gradient or blur.
 * Accent `#5AA8FF` / `#0E5AA7` (same hue in both themes, 49-52° away from the best-lap violet);
 * red / green stay reserved for slower / faster.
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
  /** dim colour for large text and unit labels, and the outline of every interactive element
   *  (field, segmented, switch, chip: ≥ 3:1, WCAG 1.4.11); `border` is decorative only */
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
  bg: '#070B14',
  surface: '#0F1626',
  surfaceAlt: '#17203A',
  border: '#26324F',
  text: '#EEF3FF',
  textDim: '#9FB0D0',
  textFaint: '#7083A8',
  accent: '#5AA8FF',
  onAccent: '#04112B',
  accentSoft: '#5AA8FF29',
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
  bg: '#EEF2FA',
  surface: '#FFFFFF',
  surfaceAlt: '#E2E8F5',
  border: '#C5CFE4',
  text: '#0A1226',
  textDim: '#4A5878',
  textFaint: '#6A7898',
  accent: '#0E5AA7',
  onAccent: '#FFFFFF',
  accentSoft: '#0E5AA71F',
  faster: '#08713F',
  slower: '#C2261D',
  personalBest: '#6A3BD0',
  warning: '#8A5300',
  danger: '#B3261E',
  signalGood: '#08713F',
  signalFair: '#8A5300',
  signalPoor: '#B3261E',
  speedScale: speedScaleLight,
  pressed: '#0A122614',
  scrim: '#0A122699',
  sectors: ['#0072B2', '#7A6A00', '#A8507E', '#007A5A', '#5B47C8', '#4A4F57'],
};

/**
 * Live screen palette: always dark (instrument mode, max contrast, OLED-friendly) whatever the
 * theme. The background blends neutral → faster / slower; white text stays ≥ 4.5:1 on all three.
 */
export const liveColors = {
  neutral: '#070B14',
  faster: '#0B7140',
  slower: '#A11F1A',
  text: '#FFFFFF',
  textDim: '#E6EBF0',
  personalBest: '#D9C2FF',
  accent: '#B3D6FF',
} as const;

/**
 * Line-crossing flash (Live), drawn behind the white figures: faster than the reference,
 * slower, new best lap, no reference yet. Each keeps white text ≥ 3:1 (large text) at full
 * strength, and the flash peaks below full opacity over the dark background.
 */
export const liveFlashColors = {
  faster: '#0F7F46',
  slower: '#C62A22',
  best: '#7446D6',
  neutral: '#1C7EA8',
} as const;

export type LiveFlashTone = keyof typeof liveFlashColors;

/** Live « glass » panel: flat white fill + white outline, no BlurView. */
export const liveGlass = { fill: '#FFFFFF1A', border: '#FFFFFF38' } as const;

/** Live gauge ticks, lit / unlit (lit vs unlit ≥ 4:1 on every Live background). */
export const liveGauge = { on: '#FFFFFF', off: '#FFFFFF33' } as const;

/** 4-pt grid. `space(4)` = 16. */
export const GRID = 4;
export const space = (n: number): number => n * GRID;

/** `xs` = gauge ticks. Outlines of interactive elements use `textFaint`, never `border` (decorative). */
export const radius = { xs: 2, sm: 6, md: 12, lg: 20, pill: 999 } as const;

/** Segmented gauge geometry (pt): gap between ticks, default tick size (6 to 16 in the app, 28 on Live). */
export const gaugeMetrics = {
  gap: 2,
  height: 16,
  tickWidth: 8,
  minHeight: 6,
  maxHeight: 16,
  liveHeight: 28,
} as const;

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
    letterSpacing: 1.4,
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
    letterSpacing: 0, // tight digits fuse under vibration
    maxFontSizeMultiplier: 1,
  },
  numericL: {
    fontFamily: fontFamilies.numeric,
    fontSize: 56,
    lineHeight: 60,
    letterSpacing: 0,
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
