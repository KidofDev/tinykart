/** Render tests of screens with stubbed services (testIDs, texts, actions). */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { Lap } from '@chrono/timing-core';

import { SafeAreaProvider } from 'react-native-safe-area-context';

import i18n from '@/i18n';
import type { StoredSession } from '@/services/contracts';

import { SummaryScreen } from '../sessions/SummaryScreen';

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

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  router: { replace: (...a: unknown[]) => mockReplace(...a), push: jest.fn(), back: jest.fn() },
  useFocusEffect: (cb: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require('react') as typeof import('react');
    useEffect(cb, [cb]);
  },
}));

const lap = (n: number, timeMs: number, s: (number | null)[]): Lap => ({
  n,
  startT: n * 60000,
  endT: n * 60000 + timeMs,
  timeMs,
  distanceM: 900,
  sectorMs: s,
  maxSpeed: 25,
  minSpeed: 8,
  valid: true,
  fixRange: [0, 1],
});

const session: StoredSession = {
  id: 's1',
  trackId: 't1',
  startedAt: 1_700_000_000_000,
  endedAt: 1_700_000_600_000,
  source: 'replay',
  lapCount: 3,
  bestLapMs: 50_000,
  theoreticalBestMs: 49_500,
  consistency: 92,
  setup: {},
  laps: [
    lap(1, 52_000, [17_000, 18_000, 17_000]),
    lap(2, 50_000, [16_500, 17_000, 16_500]),
    lap(3, 50_600, [16_200, 17_900, 16_500]),
  ],
};

const updateSetup = jest.fn(async () => {});
const mockServices = {
  repos: {
    sessions: {
      get: jest.fn(async () => session),
      list: jest.fn(async () => [{ ...session, id: 's0', startedAt: 1, bestLapMs: 51_000 }]),
      updateSetup,
    },
    karts: { list: jest.fn(async () => []) },
    tracks: {
      get: jest.fn(async () => ({
        id: 't1',
        name: 'Circuit test',
        start: { a: { lat: 0, lon: 0 }, b: { lat: 0, lon: 0.001 } },
        direction: 1,
        splits: [],
        source: 'user',
        createdAt: 0,
        updatedAt: 0,
      })),
    },
  },
};
jest.mock('@/services/registry', () => ({ getServices: () => mockServices }));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const renderScreen = (ui: React.ReactElement) =>
  render(<SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>);

beforeAll(async () => {
  await i18n.changeLanguage('fr');
});

describe('SummaryScreen', () => {
  it('shows the automatic summary and saves setup notes', async () => {
    await renderScreen(<SummaryScreen id="s1" />);
    expect(await screen.findByText('Circuit test')).toBeTruthy();
    expect(screen.getByTestId('summary-best-lap')).toBeTruthy();
    expect(screen.getByText('Nouveau record sur ce circuit !')).toBeTruthy();
    // progression vs previous session (51.00 → 50.00)
    expect(screen.getByText(/vs dernière session/)).toBeTruthy();
    // coach: sector 2 loses the most
    expect(screen.getByText(/secteur 2/)).toBeTruthy();

    // setup notes are folded, then saved automatically
    expect(screen.queryByTestId('setup-form')).toBeNull();
    await fireEvent.press(screen.getByTestId('summary-setup-toggle'));
    await fireEvent.changeText(screen.getByTestId('setup-pressure-front'), '0,62');
    await fireEvent.changeText(screen.getByTestId('setup-notes'), 'Pneus neufs');
    await waitFor(() => expect(updateSetup).toHaveBeenCalled(), { timeout: 3000 });
    const calls = updateSetup.mock.calls as unknown as [string, Record<string, unknown>][];
    const lastCall = calls[calls.length - 1]!;
    expect(lastCall[0]).toBe('s1');
    expect(lastCall[1]).toMatchObject({ tyrePressureFrontBar: 0.62, notes: 'Pneus neufs' });
    // main exit: the analysis
    await fireEvent.press(screen.getByTestId('summary-open-analysis'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/session/s1'));
  });

  it('renders in English', async () => {
    await i18n.changeLanguage('en');
    await renderScreen(<SummaryScreen id="s1" />);
    expect(await screen.findByText('New record at this track!')).toBeTruthy();
    await i18n.changeLanguage('fr');
  });
});
