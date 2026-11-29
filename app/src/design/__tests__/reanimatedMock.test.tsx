/**
 * The global Reanimated mock (`mocks/reanimated.tsx`, mapped in app/package.json) must be rich
 * enough to render feature screens, the Live screen included (frame callback clock, flash).
 */
import { describe, expect, jest, test } from '@jest/globals';
import { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import type { TimingEvent } from '@chrono/timing-core';

import { LiveScreen } from '@/features/live/LiveScreen';
import { useRunningClock } from '@/features/live/useRunningClock';
import { setLiveController } from '@/stores/live';
import type { LiveController, LiveSnapshot } from '@/stores/liveSession';

import { advanceFrames, resetFrameClock } from './mocks/reanimated';
import { renderWithTheme } from './mocks/renderWithTheme';

jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...a: unknown[]) => void, ...args: unknown[]) => fn(...args),
  scheduleOnUI: (fn: (...a: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: () => {} }));
jest.mock('expo-screen-orientation', () => ({
  lockAsync: () => Promise.resolve(),
  unlockAsync: () => Promise.resolve(),
  OrientationLock: { LANDSCAPE: 5 },
}));
jest.mock('expo-speech', () => ({ speak: jest.fn(), stop: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => {},
}));
jest.mock('@/services/registry', () => ({
  getServices: () => ({ repos: { tracks: { get: async () => null } } }),
}));

describe('reanimated mock', () => {
  test('animations resolve instantly; Easing is complete', () => {
    expect(withSequence(withTiming(0.85), withTiming(0))).toBe(0);
    expect(withDelay(100, withRepeat(withTiming(1), -1, true))).toBe(1);
    expect(interpolate(5, [0, 10], [0, 100])).toBe(50);
    expect(interpolate(20, [0, 10], [0, 100], 'clamp')).toBe(100);
    for (const f of [Easing.linear, Easing.quad, Easing.cubic, Easing.sin, Easing.circle]) {
      expect(f(0)).toBeCloseTo(0);
      expect(f(1)).toBeCloseTo(1);
    }
    expect(Easing.out(Easing.cubic)(0.5)).toBeCloseTo(0.875);
    expect(Easing.inOut(Easing.quad)(0.5)).toBeCloseTo(0.5);
    expect(Easing.bezier(0.25, 0.1, 0.25, 1).factory()(1)).toBeCloseTo(1);
    expect(Easing.steps(4)(0.3)).toBe(0.5);
    expect(Easing.bounce(1)).toBeCloseTo(1);
    expect(runOnJS((a: number) => a * 2)(2)).toBe(4);
  });

  test('shared values are stable; derived values and reactions follow', async () => {
    const seen: number[] = [];
    const instances = new Set<unknown>();
    function Probe({ n }: { n: number }) {
      instances.add(useSharedValue(n));
      const doubled = useDerivedValue(() => n * 2);
      useAnimatedReaction(
        () => n,
        (cur) => seen.push(cur),
      );
      return <Text testID="d">{doubled.value}</Text>;
    }
    function Host() {
      const [n, setN] = useState(1);
      return (
        <>
          <Probe n={n} />
          <Pressable testID="inc" onPress={() => setN(3)} />
        </>
      );
    }
    await renderWithTheme(<Host />);
    expect(screen.getByTestId('d').props.children).toBe(2);
    await fireEvent.press(screen.getByTestId('inc'));
    expect(screen.getByTestId('d').props.children).toBe(6);
    expect(seen).toEqual([1, 3]);
    expect(instances.size).toBe(1);
  });

  test('useFrameCallback drives the Live running clock', async () => {
    resetFrameClock();
    let read: () => number = () => -1;
    function Clock() {
      const { lapMs, publish } = useRunningClock();
      read = () => lapMs.get();
      useEffect(() => publish({ running: true, lapMs: 1000, at: 0, rate: 1 }), [publish]);
      return null;
    }
    await renderWithTheme(<Clock />);
    await act(async () => advanceFrames(500));
    expect(read()).toBeGreaterThanOrEqual(1400);
    expect(read()).toBeLessThanOrEqual(1500);
  });
});

describe('Live screen renders with the mock', () => {
  test('mounts, shows the display and flashes on a lap', async () => {
    const lapListeners = new Set<(e: TimingEvent) => void>();
    const snapshot: LiveSnapshot = {
      phase: 'locating',
      sessionId: null,
      track: null,
      learnt: false,
      state: null,
      status: { state: 'searching', quality: 'none' } as unknown as LiveSnapshot['status'],
      laps: [],
      fixCount: 0,
      error: null,
    };
    const controller: LiveController = {
      start: async () => 's1',
      stop: async () => null,
      cancel: async () => {},
      getSnapshot: () => snapshot,
      getAnchor: () => ({ running: false, lapMs: 0, at: 0, rate: 1 }),
      subscribe: () => () => {},
      onEvent: (cb) => {
        lapListeners.add(cb);
        return () => lapListeners.delete(cb);
      },
      flush: async () => {},
    };
    setLiveController(controller);
    await renderWithTheme(<LiveScreen />);
    expect(screen.getByTestId('live-screen')).toBeTruthy();
    expect(screen.getByTestId('live-display')).toBeTruthy();
    expect(screen.getByTestId('live-banner')).toBeTruthy();
    expect(lapListeners.size).toBe(1);
    await act(async () => {
      for (const l of lapListeners)
        l({
          type: 'lap',
          t: 0,
          isBest: true,
          deltaMs: -420,
          lap: { n: 1, timeMs: 50_000 },
        } as unknown as TimingEvent);
    });
    expect(screen.getByTestId('live-flash', { includeHiddenElements: true })).toBeTruthy();
    setLiveController(null);
  });
});
