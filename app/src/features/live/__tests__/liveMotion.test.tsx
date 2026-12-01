/**
 * Live motion: line-crossing flash (green / red / violet / cyan by lap tone) with its haptic,
 * delta bar, best-lap celebration, flash colours readable under white figures.
 */
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import type { TimingEvent } from '@chrono/timing-core';

import { contrastRatio, LiveDisplay, liveColors, liveFlashColors } from '@/design';
import { deltaBarValue } from '@/design/components/LiveDisplay';
import { makeMutable, takeSequenceLog } from '@/design/__tests__/mocks/reanimated';
import { renderWithTheme } from '@/design/__tests__/mocks/renderWithTheme';
import { setLiveController } from '@/stores/live';
import type { LiveController, LiveSnapshot } from '@/stores/liveSession';

import { lapTone } from '../announcer';
import { FLASH_PEAK, flashColor } from '../LapFlash';
import { LiveScreen } from '../LiveScreen';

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
  getServices: () => ({
    repos: {
      tracks: { get: async () => null },
      settings: { get: async () => null, save: async () => {}, set: async () => {} },
    },
  }),
}));

type Lap = Extract<TimingEvent, { type: 'lap' }>;
const lapEvent = (isBest: boolean, deltaMs: number | null): Lap =>
  ({ type: 'lap', t: 0, isBest, deltaMs, lap: { n: 2, timeMs: 50_000 } }) as unknown as Lap;

afterEach(() => {
  jest.clearAllMocks();
  setLiveController(null);
});

describe('lap tone', () => {
  test('best, faster, slower, no reference', () => {
    expect(lapTone(lapEvent(true, -300))).toBe('best');
    expect(lapTone(lapEvent(false, -120))).toBe('faster');
    expect(lapTone(lapEvent(false, 250))).toBe('slower');
    // first lap: best by definition, but nothing to compare with
    expect(lapTone(lapEvent(true, null))).toBe('neutral');
    expect(lapTone(lapEvent(false, 0))).toBe('neutral');
  });

  test('flash colours keep the white figures readable (large text ≥ 3:1)', () => {
    for (const c of Object.values(liveFlashColors)) {
      expect(contrastRatio(liveColors.text, c)).toBeGreaterThanOrEqual(3);
    }
    expect(flashColor('faster')).toBe(liveFlashColors.faster);
    expect(flashColor('slower')).toBe(liveFlashColors.slower);
    expect(flashColor('best')).toBe(liveFlashColors.best);
  });
});

async function renderLive() {
  const listeners = new Set<(e: TimingEvent) => void>();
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
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    flush: async () => {},
  };
  setLiveController(controller);
  await renderWithTheme(<LiveScreen />);
  const emit = async (e: TimingEvent) =>
    act(async () => {
      for (const l of listeners) l(e);
    });
  return { emit };
}

const flashStyle = () =>
  StyleSheet.flatten(
    screen.getByTestId('live-flash', { includeHiddenElements: true }).props.style,
  ) as { backgroundColor?: string; opacity?: number };

describe('line-crossing flash', () => {
  test('green when faster, red when slower, violet for a best lap, with their haptics', async () => {
    const { emit } = await renderLive();
    // behind the figures: inside the display, not over the whole screen
    const display = screen.getByTestId('live-display');
    expect(within(display).getByTestId('live-flash', { includeHiddenElements: true })).toBeTruthy();
    takeSequenceLog();

    await emit(lapEvent(false, -150));
    expect(flashStyle().backgroundColor).toBe(liveFlashColors.faster);
    expect(takeSequenceLog()).toContainEqual([FLASH_PEAK, 0]);
    expect(Haptics.impactAsync).toHaveBeenLastCalledWith(Haptics.ImpactFeedbackStyle.Heavy);

    await emit(lapEvent(false, 320));
    expect(flashStyle().backgroundColor).toBe(liveFlashColors.slower);
    expect(Haptics.notificationAsync).toHaveBeenLastCalledWith(
      Haptics.NotificationFeedbackType.Warning,
    );

    await emit(lapEvent(true, -400));
    expect(flashStyle().backgroundColor).toBe(liveFlashColors.best);
    expect(Haptics.notificationAsync).toHaveBeenLastCalledWith(
      Haptics.NotificationFeedbackType.Success,
    );

    await emit(lapEvent(true, null));
    expect(flashStyle().backgroundColor).toBe(liveFlashColors.neutral);
    // faded back once done: never left over the figures
    expect(flashStyle().opacity).toBe(0);
  });
});

// DIRECTION.md §2.7 (« under a lap flash every figure is white »). The helper `liveFigureColor` and
// its tokens are tested in design/__tests__/tokens.test.ts, but LiveDisplay does not apply it yet:
// the best-lap violet stays violet on the violet flash. These two render tests document that and
// are `test.failing` until D3 wires the flash into LiveDisplay (a `flash` shared value prop):
// then remove `.failing` and drop the cast below.
describe('white figures under a lap flash (rendered)', () => {
  const live = {
    lapTimeMs: 1000,
    deltaMs: -150,
    lastLapMs: 51_240,
    bestLapMs: 51_240,
    lastLapIsBest: true,
    lapN: 3,
    sector: 0,
    signal: 'good' as const,
    predictedMs: 51_300,
    viewport: { width: 800, height: 400 },
  };
  const figureColor = (id: string, text: string) =>
    (
      StyleSheet.flatten(within(screen.getByTestId(id)).getByText(text).props.style) as {
        color?: string;
      }
    ).color;
  // the flash is an `underlay` + a shared value; `flash` is the prop D3 adds
  const withFlash = (peak: number) => ({ flash: makeMutable(peak) }) as object;

  test.failing('« Best » is white at the peak of the flash', async () => {
    await renderWithTheme(<LiveDisplay {...live} {...withFlash(FLASH_PEAK)} />);
    expect(figureColor('live-best', '51.24')).toBe(liveColors.text);
  });

  test.failing('« Last » (a best lap) is white at the peak of the flash', async () => {
    await renderWithTheme(<LiveDisplay {...live} {...withFlash(FLASH_PEAK)} />);
    expect(figureColor('live-last', '51.24')).toBe(liveColors.text);
  });

  test('at rest (no flash) « Best » keeps its violet', async () => {
    await renderWithTheme(<LiveDisplay {...live} />);
    expect(figureColor('live-best', '51.24')).toBe(liveColors.personalBest);
  });
});

describe('LiveDisplay motion', () => {
  const base = {
    lapTimeMs: 1000,
    deltaMs: null,
    lastLapMs: null,
    bestLapMs: null,
    lapN: 1,
    sector: 0,
    signal: 'good' as const,
    predictedMs: null,
    viewport: { width: 800, height: 400 },
  };

  test('delta bar position', () => {
    expect(deltaBarValue(null)).toBe(0);
    expect(deltaBarValue(-500, 1000)).toBe(0.5);
    expect(deltaBarValue(2500, 1000)).toBe(-1);
    expect(deltaBarValue(-5000, 1000)).toBe(1);
  });

  test('delta bar is decorative and follows the delta', async () => {
    await renderWithTheme(<LiveDisplay {...base} deltaMs={-500} />);
    expect(screen.queryByTestId('live-delta-bar')).toBeNull();
    const bar = screen.getByTestId('live-delta-bar', { includeHiddenElements: true });
    const scales = bar.children
      .filter((c): c is Exclude<typeof c, string> => typeof c !== 'string')
      .map((c) => StyleSheet.flatten(c.props.style) as { transform?: { scaleX?: number }[] })
      .map((s) => s.transform?.find((t) => 'scaleX' in t)?.scaleX)
      .filter((v): v is number => v != null);
    expect(scales[0]).toBeCloseTo(0.5);
    expect(scales[1]).toBeLessThan(0.001);
  });

  test('a new best lap pulses « Best » once; not on the first lap', async () => {
    const bests = [null, 52_000, 51_400];
    function Host() {
      const [i, setI] = useState(0);
      return (
        <>
          <LiveDisplay {...base} bestLapMs={bests[i] ?? null} />
          <Pressable testID="next" onPress={() => setI((n) => n + 1)} />
        </>
      );
    }
    await renderWithTheme(<Host />);
    takeSequenceLog();
    await fireEvent.press(screen.getByTestId('next'));
    expect(takeSequenceLog()).toEqual([]);
    await fireEvent.press(screen.getByTestId('next'));
    const log = takeSequenceLog();
    expect(log).toContainEqual([1, 0]);
    expect(log.some((steps) => steps[0] === 1.14)).toBe(true);
    // the ring ends hidden
    const ring = StyleSheet.flatten(
      screen.getByTestId('live-best-ring', { includeHiddenElements: true }).props.style,
    ) as { opacity?: number };
    expect(ring.opacity).toBe(0);
  });
});
