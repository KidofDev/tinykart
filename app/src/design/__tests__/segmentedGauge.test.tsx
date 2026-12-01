import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';

import {
  batteryGauge,
  BATTERY_SEGMENTS,
  DELTA_SEGMENTS,
  DELTA_STEP_MS,
  deltaLit,
  deltaValueText,
  deltaTicks,
  GAUGE_ENTRY_MAX_MS,
  GAUGE_STAGGER_MS,
  GAUGE_TICK_MS,
  levelLitCount,
  levelValueText,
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
    await renderWithTheme(<SegmentedGauge deltaMs={-250} accessibilityLabel="Gauge" testID="g" />);
    const c = tickColors('g', 24);
    expect(c.filter((x) => x === darkColors.faster)).toHaveLength(5);
    expect(c.filter((x) => x === darkColors.surfaceAlt)).toHaveLength(19);
    expect(c.slice(12, 17).every((x) => x === darkColors.faster)).toBe(true);
  });

  test('slower delta is red and on the left, in the light theme too', async () => {
    await renderWithTheme(
      <SegmentedGauge deltaMs={200} accessibilityLabel="Gauge" testID="g" />,
      'light',
    );
    const c = tickColors('g', 24);
    expect(c.slice(8, 12).every((x) => x === lightColors.slower)).toBe(true);
    expect(c.filter((x) => x === lightColors.slower)).toHaveLength(4);
    expect(c.slice(12).every((x) => x === lightColors.surfaceAlt)).toBe(true);
  });

  test('delta gauge with no delta lights nothing', async () => {
    await renderWithTheme(<SegmentedGauge deltaMs={null} accessibilityLabel="Gauge" testID="g" />);
    expect(tickColors('g', 24).every((x) => x === darkColors.surfaceAlt)).toBe(true);
  });

  test('level gauge: lit count and tone (battery 12 % → 1 of 8 in danger)', async () => {
    const b = batteryGauge(12);
    await renderWithTheme(
      <SegmentedGauge
        value={b.value}
        tone={b.tone}
        segments={BATTERY_SEGMENTS}
        accessibilityLabel="Gauge"
        testID="g"
      />,
    );
    const c = tickColors('g', 8);
    expect(c[0]).toBe(darkColors.signalPoor);
    expect(c.slice(1).every((x) => x === darkColors.surfaceAlt)).toBe(true);
  });

  test('progression: 60 % of 16 ticks in accent', async () => {
    await renderWithTheme(
      <SegmentedGauge value={0.6} segments={16} accessibilityLabel="Gauge" testID="g" />,
    );
    const c = tickColors('g', 16);
    expect(c.filter((x) => x === darkColors.accent)).toHaveLength(10);
  });

  test('geometry: gap 2, tick 8 × 16, radius xs (2)', async () => {
    await renderWithTheme(<SegmentedGauge value={1} accessibilityLabel="Gauge" testID="g" />);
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
    await renderWithTheme(
      <SegmentedGauge value={1} stretch accessibilityLabel="Gauge" testID="g" />,
    );
    const tick = StyleSheet.flatten(screen.getByTestId('g-tick-0').props.style) as {
      flex?: number;
      width?: number;
    };
    expect(tick.flex).toBe(1);
    expect(tick.width).toBeUndefined();
  });

  test('Live (onDark): white lit ticks, translucent white unlit ticks, whatever the delta', async () => {
    await renderWithTheme(
      <SegmentedGauge deltaMs={150} onDark height={28} accessibilityLabel="Gauge" testID="g" />,
      'light',
    );
    const c = tickColors('g', 24);
    expect(c.filter((x) => x === liveGauge.on)).toHaveLength(3);
    expect(c.filter((x) => x === liveGauge.off)).toHaveLength(21);
    expect(c.some((x) => x === lightColors.slower)).toBe(false);
  });

  test('Live never animates, even with animateIn', async () => {
    await renderWithTheme(
      <SegmentedGauge deltaMs={-100} onDark animateIn accessibilityLabel="Gauge" testID="g" />,
    );
    expect(bg('g-tick-12')).toBe(liveGauge.on);
  });

  test('accessibility: a delta is an image with its signed value spoken', async () => {
    await renderWithTheme(<SegmentedGauge deltaMs={-100} accessibilityLabel="Delta" testID="d" />);
    const p = screen.getByLabelText('Delta').props;
    expect(p.accessible).toBe(true);
    expect(p.accessibilityRole).toBe('image');
    expect(p.accessibilityValue).toEqual({ text: '-0.10 s' });
  });

  test('accessibility: a level gauge is a progress with its value (« 12 % ») and lit count', async () => {
    await renderWithTheme(<SegmentedGauge value={0.12} accessibilityLabel="Battery" testID="b" />);
    const p = screen.getByLabelText('Battery').props;
    expect(p.accessibilityRole).toBe('progressbar');
    expect(p.accessibilityValue).toEqual({ min: 0, max: 8, now: 1, text: '12 %' });
  });

  test('accessibility: valueText overrides the default spoken value', async () => {
    await renderWithTheme(
      <SegmentedGauge value={1} valueText="Charging, full" accessibilityLabel="Battery" />,
    );
    expect(screen.getByLabelText('Battery').props.accessibilityValue.text).toBe('Charging, full');
  });

  test('spoken values: signed seconds with the locale separator, percent, unknown', () => {
    expect(deltaValueText(-100, 'en')).toBe('-0.10 s');
    expect(deltaValueText(-100, 'fr')).toBe('-0,10 s');
    expect(deltaValueText(1234, 'fr-FR')).toBe('+1,23 s');
    expect(deltaValueText(0)).toBe('+0.00 s');
    expect(deltaValueText(null)).toBe('—');
    expect(levelValueText(0.5)).toBe('50 %');
    expect(levelValueText(3)).toBe('100 %');
    expect(levelValueText(undefined)).toBe('—');
  });

  test('odd segment counts: the zero sits on floor(n / 2) everywhere', () => {
    // 5 ticks: mid = 2 → faster lights 2.., slower lights ..1
    expect(deltaTicks(-100, 5)).toEqual([false, false, true, true, false]);
    expect(deltaTicks(100, 5)).toEqual([true, true, false, false, false]);
  });

  test('Live metrics and tick colours are exact', async () => {
    expect(gaugeMetrics).toMatchObject({
      gap: 2,
      height: 16,
      tickWidth: 8,
      minHeight: 6,
      maxHeight: 16,
      liveHeight: 28,
    });
    expect(liveGauge).toEqual({ on: '#FFFFFF', off: '#FFFFFF33' });
    await renderWithTheme(
      <SegmentedGauge
        deltaMs={-100}
        onDark
        height={gaugeMetrics.liveHeight}
        accessibilityLabel="Delta"
        testID="g"
      />,
    );
    const tick = StyleSheet.flatten(screen.getByTestId('g-tick-0').props.style) as {
      height: number;
    };
    expect(tick.height).toBe(28);
    expect(bg('g-tick-0')).toBe('#FFFFFF33');
    expect(bg('g-tick-12')).toBe('#FFFFFF');
  });
});

describe('entry animation (calm screens)', () => {
  test('animateIn: lit ticks start unlit and light up through an overlay', async () => {
    await renderWithTheme(
      <SegmentedGauge value={0.5} animateIn accessibilityLabel="Gauge" testID="g" />,
    );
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

  test('only at mount: a tick lit later appears at once, no overlay', async () => {
    function Host() {
      const [v, setV] = useState(0.25); // 2 of 8 lit at mount
      return (
        <>
          <SegmentedGauge value={v} animateIn accessibilityLabel="Gauge" testID="g" />
          <Pressable testID="more" onPress={() => setV(0.5)} />
        </>
      );
    }
    await renderWithTheme(<Host />);
    // lit at mount: base unlit + overlay in the lit colour
    expect(bg('g-tick-1')).toBe(darkColors.surfaceAlt);
    await fireEvent.press(screen.getByTestId('more'));
    // ticks 2 and 3 are lit by the update: plain lit ticks, no entry
    expect(bg('g-tick-2')).toBe(darkColors.accent);
    expect(bg('g-tick-3')).toBe(darkColors.accent);
  });

  test('Reduce Motion: ticks are lit at once, no overlay', async () => {
    mocks.setReducedMotion(true);
    await renderWithTheme(
      <SegmentedGauge value={0.5} animateIn accessibilityLabel="Gauge" testID="g" />,
    );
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
