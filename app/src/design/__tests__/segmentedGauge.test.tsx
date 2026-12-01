import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { StyleSheet } from 'react-native';
import { screen } from '@testing-library/react-native';

import {
  batteryGauge,
  BATTERY_SEGMENTS,
  DELTA_SEGMENTS,
  DELTA_STEP_MS,
  deltaLit,
  deltaTicks,
  GAUGE_ENTRY_MAX_MS,
  GAUGE_STAGGER_MS,
  GAUGE_TICK_MS,
  levelLitCount,
  SegmentedGauge,
  signalGauge,
  SIGNAL_SEGMENTS,
} from '../components/SegmentedGauge';
import { contrastRatio, mix } from '../color';
import { darkColors, gaugeMetrics, lightColors, liveColors, liveGauge, radius } from '../tokens';
import { renderWithTheme } from './mocks/renderWithTheme';

jest.mock('react-native-reanimated', () => jest.requireActual('./mocks/reanimated'));

const mocks = jest.requireActual('./mocks/reanimated') as {
  setReducedMotion: (v: boolean) => void;
};
afterEach(() => mocks.setReducedMotion(false));

const bg = (testID: string) =>
  (StyleSheet.flatten(screen.getByTestId(testID).props.style) as { backgroundColor?: string })
    .backgroundColor;
const tickColors = (id: string, n: number) =>
  Array.from({ length: n }, (_, i) => bg(`${id}-tick-${i}`));

describe('pure rules', () => {
  test('delta: 24 ticks, 0.05 s each, saturating at ±0.6 s', () => {
    expect(DELTA_SEGMENTS).toBe(24);
    expect(DELTA_STEP_MS).toBe(50);
    expect(deltaLit(-250)).toEqual({ side: 'faster', count: 5 });
    expect(deltaLit(200)).toEqual({ side: 'slower', count: 4 });
    expect(deltaLit(-600)).toEqual({ side: 'faster', count: 12 });
    expect(deltaLit(-5000)).toEqual({ side: 'faster', count: 12 });
    expect(deltaLit(5000)).toEqual({ side: 'slower', count: 12 });
  });

  test('delta: zero, below half a tick, unknown → nothing lit', () => {
    for (const d of [0, 24, -24, null, undefined, NaN, Infinity])
      expect(deltaLit(d)).toEqual({ side: null, count: 0 });
    expect(deltaTicks(0).some(Boolean)).toBe(false);
  });

  test('delta: faster fills to the RIGHT of the zero, slower to the LEFT', () => {
    const faster = deltaTicks(-250);
    expect(faster.slice(0, 12).some(Boolean)).toBe(false);
    expect(faster.slice(12).filter(Boolean)).toHaveLength(5);
    expect(faster.slice(12, 17).every(Boolean)).toBe(true);
    const slower = deltaTicks(200);
    expect(slower.slice(12).some(Boolean)).toBe(false);
    expect(slower.slice(8, 12).every(Boolean)).toBe(true);
    expect(slower.filter(Boolean)).toHaveLength(4);
  });

  test('delta rounds to the nearest tick (0.074 s → 1, 0.076 s → 2)', () => {
    expect(deltaLit(74).count).toBe(1);
    expect(deltaLit(76).count).toBe(2);
  });

  test('level: ceil, any value above 0 lights one tick, clamped to the segments', () => {
    expect(levelLitCount(0, 8)).toBe(0);
    expect(levelLitCount(0.01, 8)).toBe(1);
    expect(levelLitCount(0.12, 8)).toBe(1);
    expect(levelLitCount(0.5, 8)).toBe(4);
    expect(levelLitCount(0.6, 16)).toBe(10);
    expect(levelLitCount(1, 8)).toBe(8);
    expect(levelLitCount(7, 8)).toBe(8);
    expect(levelLitCount(-1, 8)).toBe(0);
    expect(levelLitCount(null, 8)).toBe(0);
    expect(levelLitCount(NaN, 8)).toBe(0);
  });

  test('battery: poor under 15 %, fair under 30 %, good above, accent while charging', () => {
    expect(BATTERY_SEGMENTS).toBe(8);
    expect(batteryGauge(100)).toEqual({ value: 1, tone: 'good' });
    expect(batteryGauge(50).tone).toBe('good');
    expect(batteryGauge(29).tone).toBe('fair');
    expect(batteryGauge(14).tone).toBe('poor');
    expect(batteryGauge(12, true).tone).toBe('accent');
    expect(batteryGauge(null)).toEqual({ value: 0, tone: 'neutral' });
    expect(levelLitCount(batteryGauge(12).value, BATTERY_SEGMENTS)).toBe(1);
  });

  test('signal: 5 ticks, good 5 / fair 3 / poor 1 / none 0', () => {
    const lit = (q: Parameters<typeof signalGauge>[0]) =>
      levelLitCount(signalGauge(q).value, SIGNAL_SEGMENTS);
    expect([lit('good'), lit('fair'), lit('poor'), lit('none')]).toEqual([5, 3, 1, 0]);
    expect(signalGauge('good').tone).toBe('good');
    expect(signalGauge('fair').tone).toBe('fair');
    expect(signalGauge('poor').tone).toBe('poor');
  });

  test('entry fits the budget: 100 ms per tick, 12 ms apart, ≤ 400 ms in all', () => {
    expect(GAUGE_TICK_MS).toBe(100);
    expect(GAUGE_STAGGER_MS).toBe(12);
    // the longest cascade (24 ticks left → right) at the nominal stagger
    expect(23 * GAUGE_STAGGER_MS + GAUGE_TICK_MS).toBeLessThanOrEqual(GAUGE_ENTRY_MAX_MS);
  });
});

describe('rendering', () => {
  test('delta gauge: lit ticks take the semantic colour, unlit ones surfaceAlt', async () => {
    await renderWithTheme(<SegmentedGauge deltaMs={-250} testID="g" />);
    const c = tickColors('g', 24);
    expect(c.filter((x) => x === darkColors.faster)).toHaveLength(5);
    expect(c.filter((x) => x === darkColors.surfaceAlt)).toHaveLength(19);
    expect(c.slice(12, 17).every((x) => x === darkColors.faster)).toBe(true);
  });

  test('slower delta is red and on the left, in the light theme too', async () => {
    await renderWithTheme(<SegmentedGauge deltaMs={200} testID="g" />, 'light');
    const c = tickColors('g', 24);
    expect(c.slice(8, 12).every((x) => x === lightColors.slower)).toBe(true);
    expect(c.filter((x) => x === lightColors.slower)).toHaveLength(4);
    expect(c.slice(12).every((x) => x === lightColors.surfaceAlt)).toBe(true);
  });

  test('delta gauge with no delta lights nothing', async () => {
    await renderWithTheme(<SegmentedGauge deltaMs={null} testID="g" />);
    expect(tickColors('g', 24).every((x) => x === darkColors.surfaceAlt)).toBe(true);
  });

  test('level gauge: lit count and tone (battery 12 % → 1 of 8 in danger)', async () => {
    const b = batteryGauge(12);
    await renderWithTheme(
      <SegmentedGauge value={b.value} tone={b.tone} segments={BATTERY_SEGMENTS} testID="g" />,
    );
    const c = tickColors('g', 8);
    expect(c[0]).toBe(darkColors.signalPoor);
    expect(c.slice(1).every((x) => x === darkColors.surfaceAlt)).toBe(true);
  });

  test('progression: 60 % of 16 ticks in accent', async () => {
    await renderWithTheme(<SegmentedGauge value={0.6} segments={16} testID="g" />);
    const c = tickColors('g', 16);
    expect(c.filter((x) => x === darkColors.accent)).toHaveLength(10);
  });

  test('geometry: gap 2, tick 8 × 16, radius xs (2)', async () => {
    await renderWithTheme(<SegmentedGauge value={1} testID="g" />);
    const row = StyleSheet.flatten(screen.getByTestId('g').props.style) as { gap: number };
    const tick = StyleSheet.flatten(screen.getByTestId('g-tick-0').props.style) as {
      width: number;
      height: number;
      borderRadius: number;
    };
    expect(row.gap).toBe(gaugeMetrics.gap);
    expect(row.gap).toBe(2);
    expect(tick).toMatchObject({ width: 8, height: 16, borderRadius: radius.xs });
    expect(radius.xs).toBe(2);
  });

  test('stretch: ticks share the width of the parent', async () => {
    await renderWithTheme(<SegmentedGauge value={1} stretch testID="g" />);
    const tick = StyleSheet.flatten(screen.getByTestId('g-tick-0').props.style) as {
      flex?: number;
      width?: number;
    };
    expect(tick.flex).toBe(1);
    expect(tick.width).toBeUndefined();
  });

  test('Live (onDark): white lit ticks, translucent white unlit ticks, whatever the delta', async () => {
    await renderWithTheme(<SegmentedGauge deltaMs={150} onDark height={28} testID="g" />, 'light');
    const c = tickColors('g', 24);
    expect(c.filter((x) => x === liveGauge.on)).toHaveLength(3);
    expect(c.filter((x) => x === liveGauge.off)).toHaveLength(21);
    expect(c.some((x) => x === lightColors.slower)).toBe(false);
  });

  test('Live never animates, even with animateIn', async () => {
    await renderWithTheme(<SegmentedGauge deltaMs={-100} onDark animateIn testID="g" />);
    expect(bg('g-tick-12')).toBe(liveGauge.on);
  });

  test('accessibility: delta is an image, level gauges expose their lit count as a progress', async () => {
    await renderWithTheme(
      <SegmentedGauge deltaMs={-100} accessibilityLabel="−0.10 s" testID="d" />,
    );
    expect(screen.getByLabelText('−0.10 s').props.accessibilityRole).toBe('image');
    await renderWithTheme(
      <SegmentedGauge value={0.5} accessibilityLabel="Battery 50 %" testID="b" />,
    );
    const p = screen.getByLabelText('Battery 50 %').props;
    expect(p.accessibilityRole).toBe('progressbar');
    expect(p.accessibilityValue).toEqual({ min: 0, max: 8, now: 4 });
  });
});

describe('entry animation (calm screens)', () => {
  test('animateIn: lit ticks start unlit and light up through an overlay', async () => {
    await renderWithTheme(<SegmentedGauge value={0.5} animateIn testID="g" />);
    // base = unlit colour, the lit colour comes from the overlay child
    expect(bg('g-tick-0')).toBe(darkColors.surfaceAlt);
    const overlay = screen.getByTestId('g-tick-0').children[0] as unknown as {
      props: { style: unknown };
    };
    const style = StyleSheet.flatten(overlay.props.style as never) as { backgroundColor: string };
    expect(style.backgroundColor).toBe(darkColors.accent);
    // unlit ticks stay plain
    expect(bg('g-tick-7')).toBe(darkColors.surfaceAlt);
  });

  test('Reduce Motion: ticks are lit at once, no overlay', async () => {
    mocks.setReducedMotion(true);
    await renderWithTheme(<SegmentedGauge value={0.5} animateIn testID="g" />);
    expect(bg('g-tick-0')).toBe(darkColors.accent);
  });
});

describe('contrast of the gauge (WCAG 1.4.11)', () => {
  const themes = [
    ['dark', darkColors],
    ['light', lightColors],
  ] as const;

  test.each(themes)('%s: every lit tone is ≥ 3:1 against the unlit tick and the card', (_n, c) => {
    for (const tone of [c.accent, c.faster, c.slower, c.signalGood, c.signalFair, c.signalPoor]) {
      expect(contrastRatio(tone, c.surfaceAlt)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(tone, c.surface)).toBeGreaterThanOrEqual(3);
    }
  });

  test.each([liveColors.neutral, liveColors.faster, liveColors.slower])(
    'Live: lit (white) vs unlit (white 20 %) ticks ≥ 4:1 on %s',
    (base) => {
      const unlit = mix(base, '#FFFFFF', 0x33 / 255);
      expect(contrastRatio(liveGauge.on, unlit)).toBeGreaterThanOrEqual(4);
    },
  );
});
