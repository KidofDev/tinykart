/**
 * Motion system: tokens, Reduce Motion (fades replace movement), AnimatedNumber, Toast,
 * Skeleton, SheetTransition, cross-fade layers, frame probe.
 */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import { durations } from '../../tokens';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { Metric } from '../../components/Metric';
import { Sheet } from '../../components/Sheet';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { setReducedMotion } from '../../__tests__/mocks/reanimated';
import { renderWithTheme } from '../../__tests__/mocks/renderWithTheme';
import {
  AnimatedNumber,
  FadeIn,
  FadeInItem,
  motionApi,
  motionCurves,
  motionDurations,
  motionSprings,
  PressableScale,
  REDUCED_PRESS_OPACITY,
  RefreshIndicator,
  PullToRefresh,
  Skeleton,
  STAGGER_MAX_ITEMS,
  STAGGER_MS,
  staggerDelay,
  TOAST_ACTION_DURATION_MS,
  TOAST_DURATION_MS,
  ToastProvider,
  useCrossfadeLayers,
  useSheetTransition,
  useToast,
  type ToastOptions,
} from '..';
import { emptyFrameStats, formatFrameReport, recordFrame, toReport } from '../fpsProbe';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

type Flat = {
  opacity?: number;
  transform?: Record<string, number>[];
  backgroundColor?: string;
};
const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Flat;
const transformOf = (s: Flat, key: string) => s.transform?.find((t) => key in t)?.[key];

const SAFE_AREA = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

afterEach(() => {
  setReducedMotion(false);
  jest.clearAllMocks();
});

describe('tokens', () => {
  test('durations: fast 150, standard 250, emphasis 400, shared with tokens.durations', () => {
    expect(motionDurations).toEqual({ fast: 150, standard: 250, emphasis: 400 });
    expect(durations.fast).toBe(150);
    expect(durations.base).toBe(250);
    expect(durations.standard).toBe(250);
    expect(durations.slow).toBe(400);
    expect(durations.emphasis).toBe(400);
    expect(durations.instant).toBe(0);
  });

  test('named curves and springs exist', () => {
    expect(Object.keys(motionCurves).sort()).toEqual(['accelerate', 'decelerate', 'standard']);
    expect(Object.keys(motionSprings).sort()).toEqual(['bouncy-sobre', 'gentle', 'snappy']);
    // a sober bounce: under-damped but not by much
    const b = motionSprings['bouncy-sobre'];
    const zeta = b.damping / (2 * Math.sqrt(b.stiffness * b.mass));
    expect(zeta).toBeGreaterThan(0.3);
    expect(zeta).toBeLessThan(1);
    for (const s of [motionSprings.gentle, motionSprings.snappy]) {
      expect(s.damping / (2 * Math.sqrt(s.stiffness * s.mass))).toBeGreaterThanOrEqual(0.7);
    }
  });

  test('cascade delay is capped', () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(3)).toBe(3 * STAGGER_MS);
    expect(staggerDelay(100)).toBe(STAGGER_MAX_ITEMS * STAGGER_MS);
    expect(staggerDelay(-2)).toBe(0);
  });

  test('motionApi: no entry offset under Reduce Motion', () => {
    expect(motionApi(false).enterOffset).toBeGreaterThan(0);
    expect(motionApi(true).enterOffset).toBe(0);
    expect(motionApi(false).timing('fast').duration).toBe(150);
  });
});

// qa: the first Sheet render loads Modal + PanResponder cold; under the full parallel run (35
// suites) it went past the 5 s default once (CI red, not a product bug). 20 s for this file.
jest.setTimeout(20_000);

describe('Reduce Motion: fades replace movement', () => {
  test('FadeIn rises then settles; under Reduce Motion it only fades', async () => {
    await renderWithTheme(
      <FadeIn testID="f">
        <Text>a</Text>
      </FadeIn>,
    );
    const moving = flat(screen.getByTestId('f'));
    expect(moving.opacity).toBe(1);
    expect(transformOf(moving, 'translateY')).toBe(0);
    await screen.unmount();

    setReducedMotion(true);
    await renderWithTheme(
      <FadeInItem index={4} testID="g">
        <Text>b</Text>
      </FadeInItem>,
    );
    const fading = flat(screen.getByTestId('g'));
    expect(fading.opacity).toBe(1);
    expect(fading.transform).toBeUndefined();
  });

  test('PressableScale scales down while pressed; dims instead under Reduce Motion', async () => {
    await renderWithTheme(
      <PressableScale testID="p" scaleTo={0.9} onPress={() => {}}>
        <Text>go</Text>
      </PressableScale>,
    );
    await fireEvent(screen.getByTestId('p'), 'pressIn');
    let s = flat(screen.getByTestId('p'));
    expect(transformOf(s, 'scale')).toBeCloseTo(0.9);
    expect(s.opacity).toBeUndefined();
    await fireEvent(screen.getByTestId('p'), 'pressOut');
    expect(transformOf(flat(screen.getByTestId('p')), 'scale')).toBeCloseTo(1);
    await screen.unmount();

    setReducedMotion(true);
    await renderWithTheme(
      <PressableScale testID="p" scaleTo={0.9} onPress={() => {}}>
        <Text>go</Text>
      </PressableScale>,
    );
    await fireEvent(screen.getByTestId('p'), 'pressIn');
    s = flat(screen.getByTestId('p'));
    expect(transformOf(s, 'scale')).toBe(1);
    expect(s.opacity).toBe(REDUCED_PRESS_OPACITY);
    await fireEvent(screen.getByTestId('p'), 'pressOut');
    expect(flat(screen.getByTestId('p')).opacity).toBeUndefined();
  });

  test('PressableScale keeps press, haptic and function styles', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <PressableScale
        testID="p"
        haptic="tap"
        onPress={onPress}
        style={({ pressed }) => ({ backgroundColor: pressed ? 'red' : 'blue' })}
      >
        <Text>go</Text>
      </PressableScale>,
    );
    expect(flat(screen.getByTestId('p')).backgroundColor).toBe('blue');
    await fireEvent(screen.getByTestId('p'), 'pressIn');
    expect(flat(screen.getByTestId('p')).backgroundColor).toBe('red');
    await fireEvent.press(screen.getByTestId('p'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalled();
  });

  test('Button and pressable Card react to the press (scale)', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <View>
        <Button label="Go" onPress={onPress} testID="b" />
        <Card onPress={onPress} testID="c">
          <Text>card</Text>
        </Card>
      </View>,
    );
    await fireEvent(screen.getByTestId('b'), 'pressIn');
    expect(transformOf(flat(screen.getByTestId('b')), 'scale')).toBeLessThan(1);
    await fireEvent(screen.getByTestId('c'), 'pressIn');
    expect(transformOf(flat(screen.getByTestId('c')), 'scale')).toBeLessThan(1);
    await fireEvent.press(screen.getByTestId('b'));
    await fireEvent.press(screen.getByTestId('c'));
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  test('disabled Button keeps its dimmed look (no press opacity override)', async () => {
    setReducedMotion(true);
    await renderWithTheme(<Button label="Go" disabled testID="b" />);
    expect(flat(screen.getByTestId('b')).opacity).toBe(0.4);
  });

  test('sheet transition: slides in, fades in place under Reduce Motion', async () => {
    let state: ReturnType<typeof useSheetTransition> | null = null;
    function Probe({ visible }: { visible: boolean }) {
      state = useSheetTransition(visible, 500);
      return null;
    }
    await renderWithTheme(<Probe visible />);
    let panel = StyleSheet.flatten(state!.panelStyle as object) as Flat;
    expect(transformOf(panel, 'translateY')).toBe(0);
    expect(panel.opacity).toBe(1);
    await screen.rerender(<Probe visible={false} />);
    await act(async () => {});
    expect(state!.mounted).toBe(false);
    panel = StyleSheet.flatten(state!.panelStyle as object) as Flat;
    expect(transformOf(panel, 'translateY')).toBe(500);
    await screen.unmount();

    setReducedMotion(true);
    await renderWithTheme(<Probe visible={false} />);
    panel = StyleSheet.flatten(state!.panelStyle as object) as Flat;
    expect(transformOf(panel, 'translateY')).toBe(0);
    expect(panel.opacity).toBe(0);
  });

  test('Sheet still opens and closes', async () => {
    const onClose = jest.fn();
    function Host() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <Pressable testID="toggle" onPress={() => setOpen((o) => !o)} />
          <Sheet visible={open} onClose={onClose} title="Sheet" testID="sheet">
            <Text>inside</Text>
          </Sheet>
        </>
      );
    }
    await renderWithTheme(
      <SafeAreaProvider initialMetrics={SAFE_AREA}>
        <Host />
      </SafeAreaProvider>,
    );
    expect(screen.getByText('inside')).toBeTruthy();
    await fireEvent.press(screen.getAllByLabelText('Close')[0]!);
    expect(onClose).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('toggle'));
    await act(async () => {});
    expect(screen.queryByText('inside')).toBeNull();
  });

  test('EmptyState fades in and keeps its action', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <EmptyState title="Nothing" message="Do it" action={{ label: 'Act', onPress }} />,
    );
    expect(screen.getByText('Nothing')).toBeTruthy();
    await fireEvent.press(screen.getByText('Act'));
    expect(onPress).toHaveBeenCalled();
  });

  test('Skeleton shimmers normally, stays still (no band, no opacity animation) under Reduce Motion', async () => {
    await renderWithTheme(<Skeleton height={20} testID="sk" />);
    const node = screen.getByTestId('sk', { includeHiddenElements: true });
    await fireEvent(node, 'layout', { nativeEvent: { layout: { width: 200, height: 20 } } });
    expect(screen.getByTestId('sk', { includeHiddenElements: true }).props.children).toBeTruthy();
    await screen.unmount();

    setReducedMotion(true);
    await renderWithTheme(<Skeleton height={20} testID="sk" />);
    const reduced = screen.getByTestId('sk', { includeHiddenElements: true });
    expect(reduced.props.children).toBeFalsy();
    expect(flat(reduced).opacity).toBeUndefined();
  });
});

describe('Skeleton accessibility', () => {
  test('hidden from screen readers', async () => {
    await renderWithTheme(<Skeleton height={20} width={120} testID="sk" />);
    expect(screen.queryByTestId('sk')).toBeNull();
    const node = screen.getByTestId('sk', { includeHiddenElements: true });
    expect(node.props.accessibilityElementsHidden).toBe(true);
    expect(node.props.importantForAccessibility).toBe('no-hide-descendants');
  });
});

describe('AnimatedNumber', () => {
  const fmt = (n: number) => `${n.toFixed(1)} s`;

  test('lands on the exact final value, spoken as the final value', async () => {
    await renderWithTheme(<AnimatedNumber value={83.456} format={fmt} testID="n" />);
    const node = screen.getByTestId('n');
    expect(node.props.children).toBe('83.5 s');
    expect(node.props.accessibilityLabel).toBe('83.5 s');
  });

  test('rolls to a new value and shows a dash without value', async () => {
    function Host() {
      const [v, setV] = useState<number | null>(10);
      return (
        <>
          <AnimatedNumber value={v} format={fmt} testID="n" />
          <Pressable testID="next" onPress={() => setV(-2.25)} />
          <Pressable testID="none" onPress={() => setV(null)} />
        </>
      );
    }
    await renderWithTheme(<Host />);
    expect(screen.getByTestId('n').props.children).toBe('10.0 s');
    await fireEvent.press(screen.getByTestId('next'));
    await act(async () => {});
    expect(screen.getByTestId('n').props.children).toBe('-2.3 s');
    expect(screen.getByTestId('n').props.accessibilityLabel).toBe('-2.3 s');
    await fireEvent.press(screen.getByTestId('none'));
    expect(screen.getByTestId('n').props.children).toBe('—');
  });

  test('Reduce Motion: shown directly', async () => {
    setReducedMotion(true);
    await renderWithTheme(<AnimatedNumber value={42} format={(n) => `${n}`} testID="n" />);
    expect(screen.getByTestId('n').props.children).toBe('42');
  });

  test('Metric can roll its figure and still reads its formatted value', async () => {
    await renderWithTheme(
      <Metric
        label="Laps"
        value="12"
        roll={{ value: 12, format: (n) => `${Math.round(n)}` }}
        testID="m"
      />,
    );
    expect(screen.getByTestId('m').props.accessibilityLabel).toBe('Laps, 12');
    expect(screen.getByText('12')).toBeTruthy();
  });
});

describe('Toast', () => {
  function Trigger({ options }: { options: ToastOptions }) {
    const toast = useToast();
    return (
      <>
        <Pressable testID="show" onPress={() => toast.show(options)} />
        <Pressable testID="hide" onPress={() => toast.hide()} />
      </>
    );
  }

  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test('slides in as a polite live region with a light haptic', async () => {
    await renderWithTheme(
      <ToastProvider>
        <Trigger options={{ message: 'Session deleted' }} />
      </ToastProvider>,
    );
    await fireEvent.press(screen.getByTestId('show'));
    const toast = screen.getByTestId('toast');
    expect(toast.props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByText('Session deleted')).toBeTruthy();
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);
    const s = flat(toast);
    expect(s.opacity).toBe(1);
    expect(transformOf(s, 'translateY')).toBe(0);
  });

  test('« Undo » runs the action and closes the toast', async () => {
    const undo = jest.fn();
    await renderWithTheme(
      <ToastProvider>
        <Trigger options={{ message: 'Deleted', action: { label: 'Undo', onPress: undo } }} />
      </ToastProvider>,
    );
    await fireEvent.press(screen.getByTestId('show'));
    expect(screen.getByTestId('toast-action').props.accessibilityRole).toBe('button');
    await fireEvent.press(screen.getByTestId('toast-action'));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('toast')).toBeNull();
  });

  test('closes by itself after its duration (3 s by default, 5 s with an action)', async () => {
    await renderWithTheme(
      <ToastProvider>
        <Trigger options={{ message: 'Saved' }} />
      </ToastProvider>,
    );
    await fireEvent.press(screen.getByTestId('show'));
    await act(async () => jest.advanceTimersByTime(TOAST_DURATION_MS - 100));
    expect(screen.getByTestId('toast')).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(200));
    expect(screen.queryByTestId('toast')).toBeNull();
  });

  test('a toast with an action stays 5 s (it must stay reachable)', async () => {
    await renderWithTheme(
      <ToastProvider>
        <Trigger options={{ message: 'Deleted', action: { label: 'Undo', onPress: () => {} } }} />
      </ToastProvider>,
    );
    await fireEvent.press(screen.getByTestId('show'));
    await act(async () => jest.advanceTimersByTime(TOAST_DURATION_MS + 500));
    expect(screen.getByTestId('toast')).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(TOAST_ACTION_DURATION_MS - TOAST_DURATION_MS));
    expect(screen.queryByTestId('toast')).toBeNull();
  });

  test('custom duration, hide(), and a new toast replaces the current one', async () => {
    function Two() {
      const toast = useToast();
      return (
        <>
          <Pressable testID="a" onPress={() => toast.show({ message: 'A', durationMs: 1000 })} />
          <Pressable testID="b" onPress={() => toast.show({ message: 'B' })} />
          <Pressable testID="hide" onPress={() => toast.hide()} />
        </>
      );
    }
    await renderWithTheme(
      <ToastProvider>
        <Two />
      </ToastProvider>,
    );
    await fireEvent.press(screen.getByTestId('a'));
    await fireEvent.press(screen.getByTestId('b'));
    expect(screen.queryByText('A')).toBeNull();
    expect(screen.getByText('B')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('hide'));
    expect(screen.queryByTestId('toast')).toBeNull();
    await fireEvent.press(screen.getByTestId('a'));
    await act(async () => jest.advanceTimersByTime(1100));
    expect(screen.queryByTestId('toast')).toBeNull();
  });

  test('screen reader escape closes it; iOS announces the message', async () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    try {
      await renderWithTheme(
        <ToastProvider>
          <Trigger options={{ message: 'Copied' }} />
        </ToastProvider>,
      );
      await fireEvent.press(screen.getByTestId('show'));
      expect(announce).toHaveBeenCalledWith('Copied');
      const escape = screen.getByTestId('toast').props.onAccessibilityEscape as () => void;
      await act(async () => escape());
      expect(screen.queryByTestId('toast')).toBeNull();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
      announce.mockRestore();
    }
  });
});

describe('cross-fade layers', () => {
  test('a new key adds a layer over the previous one, which leaves then goes', async () => {
    let api: ReturnType<typeof useCrossfadeLayers<string>> | null = null;
    function Probe({ k }: { k: string }) {
      api = useCrossfadeLayers(`item-${k}`, k);
      return null;
    }
    function Host() {
      const [k, setK] = useState('a');
      return (
        <>
          <Probe k={k} />
          <Pressable testID="next" onPress={() => setK('b')} />
        </>
      );
    }
    await renderWithTheme(<Host />);
    expect(api!.layers).toEqual([{ key: 'a', item: 'item-a', first: true, leaving: false }]);
    await fireEvent.press(screen.getByTestId('next'));
    expect(api!.layers.map((l) => [l.key, l.leaving, l.first])).toEqual([
      ['a', true, true],
      ['b', false, false],
    ]);
    await act(async () => api!.remove('a'));
    expect(api!.layers.map((l) => l.key)).toEqual(['b']);
  });
});

describe('pull to refresh', () => {
  test('renders content; the chrono indicator is decorative', async () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    try {
      await renderWithTheme(
        <PullToRefresh refreshing onRefresh={() => {}} testID="ptr">
          <Text>row</Text>
        </PullToRefresh>,
      );
      expect(screen.getByText('row')).toBeTruthy();
      expect(screen.queryByTestId('refresh-indicator')).toBeNull();
      expect(screen.getByTestId('refresh-indicator', { includeHiddenElements: true })).toBeTruthy();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
    }
  });

  test('the hand does not turn under Reduce Motion', async () => {
    setReducedMotion(true);
    await renderWithTheme(<RefreshIndicator refreshing testID="ri" />);
    expect(screen.getByTestId('ri', { includeHiddenElements: true })).toBeTruthy();
    const hand = screen.getByTestId('ri-hand', { includeHiddenElements: true });
    expect(transformOf(flat(hand), 'rotate')).toBe('0deg');
  });
});

describe('fpsProbe', () => {
  test('counts missed frames from frame gaps', () => {
    let s = emptyFrameStats();
    for (let i = 0; i < 58; i++) s = recordFrame(s, 1000 / 60);
    s = recordFrame(s, 50); // 2 missed at 60 Hz
    s = recordFrame(s, 20); // jitter, not a missed frame
    expect(s.frames).toBe(60);
    expect(s.dropped).toBe(2);
    expect(s.worstMs).toBe(50);
    const r = toReport(s, 'ui');
    expect(r.fps).toBeGreaterThan(55);
    expect(r.droppedRatio).toBeCloseTo(2 / 62);
    expect(formatFrameReport(r)).toContain('2 dropped');
    expect(recordFrame(s, 0)).toBe(s);
  });

  test('120 Hz displays', () => {
    const s = recordFrame(emptyFrameStats(), 25, 120);
    expect(s.dropped).toBe(2);
  });
});
