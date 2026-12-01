import { describe, expect, test } from '@jest/globals';

import { contrastRatio, luminance, mix, simulateColorVision, type ColorVision } from '../color';
import { formatDeltaMs, formatTime, deltaTone } from '../format';
import { FLASH_WHITE_AT, liveFigureColor } from '../liveFigures';
import { resolveScheme } from '../theme';
import {
  darkColors,
  lightColors,
  liveColors,
  liveFlashColors,
  space,
  type DesignColors,
} from '../tokens';

const AA = 4.5;
const AA_LARGE = 3;

/** Composites a #RRGGBBAA colour over an opaque background. */
function flatten(color: string, bg: string): string {
  if (color.length !== 9) return color;
  const a = parseInt(color.slice(7, 9), 16) / 255;
  return mix(bg, color.slice(0, 7), a);
}

const schemes: [string, DesignColors][] = [
  ['dark', darkColors],
  ['light', lightColors],
];

describe.each(schemes)('%s palette', (_name, c) => {
  const backgrounds = { bg: c.bg, surface: c.surface, surfaceAlt: c.surfaceAlt };

  test.each(['text', 'textDim', 'accent', 'faster', 'slower', 'personalBest', 'warning', 'danger'])(
    '%s is AA (4.5:1) on bg, surface and surfaceAlt',
    (key) => {
      for (const bg of Object.values(backgrounds)) {
        expect(contrastRatio(c[key as keyof DesignColors] as string, bg)).toBeGreaterThanOrEqual(
          AA,
        );
      }
    },
  );

  test('signal colours are AA on surfaces', () => {
    for (const k of ['signalGood', 'signalFair', 'signalPoor'] as const) {
      expect(contrastRatio(c[k], c.surface)).toBeGreaterThanOrEqual(AA);
      expect(contrastRatio(c[k], c.bg)).toBeGreaterThanOrEqual(AA);
    }
  });

  test('onAccent is AA on accent (primary button label)', () => {
    expect(contrastRatio(c.onAccent, c.accent)).toBeGreaterThanOrEqual(AA);
  });

  test('textFaint is reserved for large text (≥ 3:1)', () => {
    expect(contrastRatio(c.textFaint, c.bg)).toBeGreaterThanOrEqual(AA_LARGE);
    expect(contrastRatio(c.textFaint, c.surface)).toBeGreaterThanOrEqual(AA_LARGE);
  });

  test('text on the accent tint stays AA', () => {
    const tinted = flatten(c.accentSoft, c.surface);
    expect(contrastRatio(c.text, tinted)).toBeGreaterThanOrEqual(AA);
    expect(contrastRatio(c.accent, tinted)).toBeGreaterThanOrEqual(AA_LARGE);
  });

  test('speed scale: ≥ 5 stops, all ≥ 3:1 on bg (non-text graphics)', () => {
    expect(c.speedScale.length).toBeGreaterThanOrEqual(5);
    for (const s of c.speedScale) {
      expect(contrastRatio(s, c.bg)).toBeGreaterThanOrEqual(AA_LARGE);
    }
  });

  test.each<ColorVision>(['normal', 'protanopia', 'deuteranopia', 'tritanopia'])(
    'speed scale keeps a monotonic lightness order under %s vision',
    (vision) => {
      const lum = c.speedScale.map((s) => luminance(simulateColorVision(s, vision)));
      // dark theme: slow = dark → fast = bright; light theme: the ramp runs the other way in
      // contrast terms, so only the monotonicity matters.
      const increasing = lum.every((l, i) => i === 0 || l > lum[i - 1]);
      const decreasing = lum.every((l, i) => i === 0 || l < lum[i - 1]);
      expect(increasing || decreasing).toBe(true);
    },
  );

  test('sector colours are distinct and ≥ 3:1 on surface', () => {
    expect(new Set(c.sectors).size).toBe(c.sectors.length);
    for (const s of c.sectors) {
      expect(contrastRatio(s, c.surface)).toBeGreaterThanOrEqual(AA_LARGE);
    }
  });

  test('faster and slower differ in lightness too (not hue only)', () => {
    for (const v of ['deuteranopia', 'protanopia'] as const) {
      const f = luminance(simulateColorVision(c.faster, v));
      const s = luminance(simulateColorVision(c.slower, v));
      expect(f).not.toBeCloseTo(s, 2);
    }
  });
});

describe('live palette', () => {
  test.each([liveColors.neutral, liveColors.faster, liveColors.slower])(
    'white figures are AA on %s',
    (bg) => {
      expect(contrastRatio(liveColors.text, bg)).toBeGreaterThanOrEqual(AA);
      expect(contrastRatio(liveColors.textDim, bg)).toBeGreaterThanOrEqual(AA);
    },
  );
  test('personal-best violet and accent are ≥ 3:1 on every live background (huge text)', () => {
    for (const bg of [liveColors.neutral, liveColors.faster, liveColors.slower]) {
      expect(contrastRatio(liveColors.personalBest, bg)).toBeGreaterThanOrEqual(AA_LARGE);
      expect(contrastRatio(liveColors.accent, bg)).toBeGreaterThanOrEqual(AA_LARGE);
    }
  });
});

describe('grid & theme', () => {
  test('4-pt grid', () => {
    expect(space(1)).toBe(4);
    expect(space(4)).toBe(16);
  });
  test('dark by default, system follows the OS', () => {
    expect(resolveScheme('system', null)).toBe('dark');
    expect(resolveScheme('system', 'light')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
    expect(resolveScheme('light', 'dark')).toBe('light');
  });
});

describe('formatters', () => {
  test('lap times', () => {
    expect(formatTime(83456)).toBe('1:23.46');
    expect(formatTime(59999, 3)).toBe('59.999');
    expect(formatTime(59999, 1, 'floor')).toBe('59.9');
    expect(formatTime(null)).toBe('—');
  });
  test('deltas use U+2212 and a + for zero', () => {
    expect(formatDeltaMs(-1234)).toBe('−1.23');
    expect(formatDeltaMs(420)).toBe('+0.42');
    expect(formatDeltaMs(-2)).toBe('+0.00');
    expect(deltaTone(-1)).toBe('faster');
    expect(deltaTone(1)).toBe('slower');
    expect(deltaTone(0)).toBe('neutral');
  });
});

// ---------------------------------------------------------------- qa (mission improve)
describe('Live lap flash (peak 0.9 over every Live background): figures stay readable', () => {
  const PEAK = 0.9; // features/live/LapFlash.tsx FLASH_PEAK
  const bases = ['neutral', 'faster', 'slower'] as const;
  const composites = Object.entries(liveFlashColors).flatMap(([tone, flash]) =>
    bases.map((b) => [`${tone} flash on ${b}`, mix(liveColors[b], flash, PEAK)] as const),
  );

  test.each(composites)('%s: white figures and labels ≥ 3:1', (_name, bg) => {
    expect(contrastRatio(liveColors.text, bg)).toBeGreaterThanOrEqual(AA_LARGE);
    expect(contrastRatio(liveColors.textDim, bg)).toBeGreaterThanOrEqual(AA_LARGE);
    expect(contrastRatio(liveColors.accent, bg)).toBeGreaterThanOrEqual(AA_LARGE);
  });

  // DIRECTION.md §2.7: under a flash every figure is white. The best-lap violet alone was
  // 2.8:1 under the green / cyan flash (BUGS.md, qa wave 2); the rule replaces that known failure.
  describe('rule: figures turn white under a flash', () => {
    test('personalBest at rest, white from FLASH_WHITE_AT of the peak on', () => {
      expect(liveFigureColor(liveColors.personalBest, 0)).toBe(liveColors.personalBest);
      expect(liveFigureColor(liveColors.personalBest, FLASH_WHITE_AT)).toBe('#FFFFFF');
      expect(liveFigureColor(liveColors.personalBest, 1)).toBe('#FFFFFF');
    });

    test.each(Object.entries(liveFlashColors))(
      '%s flash: the best-lap figure is ≥ 3:1 at every moment of the flash, on every Live background',
      (_tone, flash) => {
        for (const base of bases)
          for (let share = 0; share <= 1.0001; share += 0.05) {
            const bg = mix(liveColors[base], flash, share * PEAK);
            const fig = liveFigureColor(liveColors.personalBest, share);
            expect(contrastRatio(fig, bg)).toBeGreaterThanOrEqual(AA_LARGE);
          }
      },
    );

    test('at the peak the figure is the white of every other figure, never violet on violet', () => {
      for (const [, bg] of composites) {
        const fig = liveFigureColor(liveColors.personalBest, 1);
        expect(fig).toBe(liveColors.text);
        expect(contrastRatio(fig, bg)).toBeGreaterThanOrEqual(AA_LARGE);
      }
    });
  });
});

describe('mission improve surfaces', () => {
  test.each(schemes)('%s: toast (inverted) text and Tip (onAccent on accent) are AA', (_n, c) => {
    expect(contrastRatio(c.bg, c.text)).toBeGreaterThanOrEqual(AA);
    expect(contrastRatio(c.onAccent, c.accent)).toBeGreaterThanOrEqual(AA);
    // refusal note of the onboarding: warning text in an outlined card
    expect(contrastRatio(c.warning, c.surface)).toBeGreaterThanOrEqual(AA);
  });
});
