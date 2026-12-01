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

import {
  contrastRatio,
  FLASH_WHITE_AT,
  LiveDisplay,
  liveColors,
  liveFlashColors,
  liveGauge,
} from '@/design';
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

// DIRECTION.md §2.7: under a lap flash every figure is white. The coloured figures (best lap in
// violet, last lap when it is a record) carry a white twin that fades in with the flash (UI thread);
// `liveFigureColor` (tokens.test.ts) is the same rule as a pure function.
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
  const hidden = { includeHiddenElements: true } as const;
  // the Reanimated mock's shared value, typed for the prop
  const shared = (v: number) => makeMutable(v) as never;
  const opacityOf = (id: string) =>
    (StyleSheet.flatten(screen.getByTestId(id, hidden).props.style) as { opacity?: number })
      .opacity;
  const colorOf = (id: string) =>
    (StyleSheet.flatten(screen.getByTestId(id, hidden).props.style) as { color?: string }).color;

  test('at rest the figures keep their colours and the white twin is invisible', async () => {
    await renderWithTheme(<LiveDisplay {...live} />);
    expect(colorOf('live-best-text')).toBe(liveColors.personalBest);
    expect(colorOf('live-last-text')).toBe(liveColors.personalBest);
    expect(opacityOf('live-best-white')).toBe(0);
    expect(opacityOf('live-last-white')).toBe(0);
  });

  test.each(['live-best', 'live-last'])(
    '« %s » is fully white at the peak of the flash',
    async (id) => {
      await renderWithTheme(
        <LiveDisplay {...live} flash={shared(FLASH_PEAK)} flashPeak={FLASH_PEAK} />,
      );
      expect(opacityOf(`${id}-white`)).toBe(1);
      // the twin is the same figure drawn in the Live white
      const twin = within(screen.getByTestId(`${id}-white`, hidden)).getByText('51.24', hidden);
      expect(StyleSheet.flatten(twin.props.style as never)).toMatchObject({
        color: liveColors.text,
      });
    },
  );

  test('it is progressive: half-way to the « all white » threshold, half white', async () => {
    const share = FLASH_WHITE_AT / 2;
    await renderWithTheme(
      <LiveDisplay {...live} flash={shared(FLASH_PEAK * share)} flashPeak={FLASH_PEAK} />,
    );
    expect(opacityOf('live-best-white')).toBeCloseTo(0.5, 5);
  });

  test('the white figures themselves have no twin (already white)', async () => {
    await renderWithTheme(<LiveDisplay {...live} flash={shared(FLASH_PEAK)} />);
    expect(screen.queryByTestId('live-predicted-white', hidden)).toBeNull();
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

  test('the delta gauge is decorative, instant and follows the delta (24 ticks of 0.05 s)', async () => {
    await renderWithTheme(<LiveDisplay {...base} deltaMs={-500} />);
    expect(screen.queryByTestId('live-delta-bar')).toBeNull();
    const bar = screen.getByTestId('live-delta-bar', { includeHiddenElements: true });
    expect(bar.props.accessibilityElementsHidden).toBe(true);
    const tick = (i: number) =>
      (
        StyleSheet.flatten(
          screen.getByTestId(`live-delta-gauge-tick-${i}`, { includeHiddenElements: true }).props
            .style,
        ) as { backgroundColor?: string }
      ).backgroundColor;
    // −0.50 s = 10 ticks to the right of the zero, white; everything else unlit; no animation
    for (let i = 12; i < 22; i++) expect(tick(i)).toBe(liveGauge.on);
    expect(tick(11)).toBe(liveGauge.off);
    expect(tick(22)).toBe(liveGauge.off);
    // never animated on Live: a plain view, no entry overlay
    expect(
      screen.getByTestId('live-delta-gauge-tick-12', { includeHiddenElements: true }).children,
    ).toHaveLength(0);
  });

  test('direction label: ▲ faster / ▼ slower, hidden at zero', async () => {
    await renderWithTheme(<LiveDisplay {...base} deltaMs={-214} />);
    expect(screen.getByTestId('live-direction').children.join('')).toContain('▲');
    await screen.unmount();
    await renderWithTheme(<LiveDisplay {...base} deltaMs={300} />);
    expect(screen.getByTestId('live-direction').children.join('')).toContain('▼');
    await screen.unmount();
    await renderWithTheme(<LiveDisplay {...base} deltaMs={0} />);
    expect(screen.queryByTestId('live-direction')).toBeNull();
  });

  test('background, label and gauge agree: under the dead band all three stay neutral', async () => {
    // −10 ms used to tint the whole screen (red or green by sign noise) next to « ▲ FASTER »
    await renderWithTheme(<LiveDisplay {...base} deltaMs={-10} />);
    expect(screen.queryByTestId('live-direction')).toBeNull();
    const tick = (i: number) =>
      (
        StyleSheet.flatten(
          screen.getByTestId(`live-delta-gauge-tick-${i}`, { includeHiddenElements: true }).props
            .style,
        ) as { backgroundColor?: string }
      ).backgroundColor;
    for (let i = 0; i < 24; i++) expect(tick(i)).toBe(liveGauge.off);
    const bg = StyleSheet.flatten(screen.getByTestId('live-display').props.style) as {
      backgroundColor?: string;
    };
    expect(String(bg.backgroundColor).toLowerCase()).toBe(liveColors.neutral.toLowerCase());
  });

  test('the running lap time keeps its label, at least 14 pt', async () => {
    await renderWithTheme(<LiveDisplay {...base} />);
    const label = within(screen.getByTestId('live-clock')).getByText('Lap time');
    expect(
      (StyleSheet.flatten(label.props.style) as { fontSize: number }).fontSize,
    ).toBeGreaterThanOrEqual(14);
  });

  test('sector indicators are display-only: 44 pt, no border, current one filled', async () => {
    await renderWithTheme(<LiveDisplay {...base} lapN={3} sector={1} sectorCount={3} />);
    const st = (n: number) =>
      StyleSheet.flatten(screen.getByTestId(`live-sector-${n}`).props.style) as {
        minHeight: number;
        backgroundColor: string;
        borderWidth?: number;
        borderBottomWidth?: number;
      };
    expect(st(2)).toMatchObject({ minHeight: 44, backgroundColor: liveColors.text });
    expect(st(1)).toMatchObject({ backgroundColor: 'transparent', borderBottomWidth: 4 });
    expect(st(1).borderWidth).toBeUndefined();
    expect(screen.getByTestId('live-sector-1').props.onPress).toBeUndefined();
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
