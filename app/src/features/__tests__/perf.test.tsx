/**
 * Performance probes (qa, `.team/PERF.md`), measured in the Jest simulator with React Profiler:
 *  - Live: React commits per second while the clock runs (frames only), with 25 Hz GPS
 *    snapshots, and on a lap event. The clock must run on a SharedValue: 0 commits per frame.
 *  - Sessions: cost of the first render with 200 sessions (ScrollView, no virtualization).
 * `PERF_REPORT=1 npx jest perf` prints the numbers used in PERF.md. The thresholds are the
 * `rebuild` figures (same file run on that branch): `improve` must not do worse.
 */
import { Profiler, type ProfilerOnRenderCallback } from 'react';
import { act, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { SessionSummary, TimingEvent, Track } from '@chrono/timing-core';

import { advanceFrames, resetFrameClock } from '@/design/__tests__/mocks/reanimated';
import { renderWithTheme } from '@/design/__tests__/mocks/renderWithTheme';
import { LiveScreen } from '@/features/live/LiveScreen';
import { SessionsScreen } from '@/features/sessions/SessionsScreen';
import { setLiveController, useLiveStore } from '@/stores/live';
import type { LiveController, LiveSnapshot } from '@/stores/liveSession';
import { mergeSettings, useSettingsStore } from '@/stores/settings';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));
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
jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
}));
jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({}),
  useFocusEffect: (cb: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require('react') as typeof import('react');
    useEffect(cb, [cb]);
  },
}));

// rendering whole screens under the full parallel run can exceed the 5 s default
jest.setTimeout(30_000);

const N_SESSIONS = 200;
const mockTrack: Track = {
  id: 't1',
  name: 'Circuit',
  start: { a: { lat: 45, lon: 5 }, b: { lat: 45, lon: 5.0002 } },
  direction: 1,
  splits: [],
  source: 'user',
  createdAt: 0,
  updatedAt: 0,
} as Track;
const mockSessions: SessionSummary[] = Array.from({ length: N_SESSIONS }, (_, i) => ({
  id: `s${i}`,
  trackId: 't1',
  startedAt: 1_700_000_000_000 + i * 3_600_000,
  endedAt: null,
  source: 'phone',
  lapCount: 10 + (i % 7),
  bestLapMs: 50_000 + i * 13,
  theoreticalBestMs: 49_800,
  consistency: 80 + (i % 20),
  setup: {},
  name: null,
}));
jest.mock('@/services/registry', () => ({
  getServices: () => ({
    kartbox: { connected: false },
    repos: {
      tracks: { get: async () => null, list: async () => [mockTrack] },
      sessions: {
        list: async () => mockSessions,
        records: async () => [{ trackId: 't1', sessionId: 's0', lapMs: 50_000 }],
      },
      settings: { get: async (_k: string, f: unknown) => f, set: async () => {} },
    },
  }),
}));

const report = (label: string, v: unknown) => {
  if (process.env.PERF_REPORT) console.log(`[perf] ${label}: ${JSON.stringify(v)}`);
};

function profiler() {
  const p = { commits: 0, ms: 0 };
  const onRender: ProfilerOnRenderCallback = (_id, _phase, actual) => {
    p.commits += 1;
    p.ms += actual;
  };
  return { p, onRender, reset: () => Object.assign(p, { commits: 0, ms: 0 }) };
}

beforeEach(() => {
  useSettingsStore.setState({
    settings: mergeSettings({ onboardingDone: true, tipsEnabled: false }),
    hydrated: true,
  });
});

describe('Live screen: React work per second', () => {
  const listeners = new Set<(e: TimingEvent) => void>();
  const base: LiveSnapshot = {
    phase: 'timing',
    sessionId: 's1',
    track: null,
    learnt: true,
    state: null,
    status: { state: 'tracking', quality: 'good' } as unknown as LiveSnapshot['status'],
    laps: [],
    fixCount: 0,
    error: null,
  };
  let snapshot = base;

  beforeEach(() => {
    resetFrameClock();
    listeners.clear();
    snapshot = base;
    const controller: LiveController = {
      start: async () => 's1',
      stop: async () => null,
      cancel: async () => {},
      getSnapshot: () => snapshot,
      getAnchor: () => ({ running: true, lapMs: 12_345, at: 0, rate: 1 }),
      subscribe: () => () => {},
      onEvent: (cb) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
      flush: async () => {},
    };
    setLiveController(controller);
    useLiveStore.setState({ snapshot });
  });
  afterEach(() => setLiveController(null));

  async function mountLive() {
    const prof = profiler();
    await renderWithTheme(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 844, height: 390 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <Profiler id="live" onRender={prof.onRender}>
          <LiveScreen />
        </Profiler>
      </SafeAreaProvider>,
    );
    for (let i = 0; i < 5; i++) await act(async () => {});
    expect(screen.getByTestId('live-screen')).toBeTruthy();
    prof.reset();
    return prof;
  }

  it('running clock only (60 frames): no React commit, the clock is a SharedValue', async () => {
    const prof = await mountLive();
    await act(async () => advanceFrames(1000));
    report('live.framesOnly.commitsPerSecond', prof.p.commits);
    expect(prof.p.commits).toBe(0);
  });

  it('25 Hz GPS snapshots for 1 s: at most one commit per snapshot', async () => {
    const prof = await mountLive();
    for (let i = 1; i <= 25; i++) {
      snapshot = { ...snapshot, fixCount: i };
      await act(async () => {
        useLiveStore.setState({ snapshot });
        advanceFrames(40);
      });
    }
    report('live.gps25Hz.commitsPerSecond', prof.p.commits);
    report('live.gps25Hz.renderMsPerSecond', Math.round(prof.p.ms * 10) / 10);
    expect(prof.p.commits).toBeLessThanOrEqual(25);
  });

  it('a lap event (flash, delta bar, haptic, voice) costs at most one React commit', async () => {
    const prof = await mountLive();
    await act(async () => {
      for (const l of listeners)
        l({
          type: 'lap',
          t: 0,
          isBest: false,
          deltaMs: -230,
          lap: { n: 2, timeMs: 50_100 },
        } as unknown as TimingEvent);
      advanceFrames(1000);
    });
    report('live.lapEvent.commits', prof.p.commits);
    expect(prof.p.commits).toBeLessThanOrEqual(1);
  });
});

describe('Sessions list: 200 sessions', () => {
  it('first render cost', async () => {
    const prof = profiler();
    const t0 = performance.now();
    await renderWithTheme(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <Profiler id="sessions" onRender={prof.onRender}>
          <SessionsScreen />
        </Profiler>
      </SafeAreaProvider>,
    );
    await screen.findByTestId('sessions-card-s199', {}, { timeout: 10_000 });
    for (let i = 0; i < 5; i++) await act(async () => {});
    const wall = performance.now() - t0;
    const cards = screen.queryAllByTestId(/^sessions-card-/).length;
    report('sessions200', {
      commits: prof.p.commits,
      renderMs: Math.round(prof.p.ms),
      wallMs: Math.round(wall),
      cardsMounted: cards,
    });
    expect(cards).toBe(N_SESSIONS);
    expect(prof.p.commits).toBeLessThanOrEqual(10);
  });
});
