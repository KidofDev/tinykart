/**
 * Mission "improve" (ux): Home (2 taps to start, first run, greeting), skeletons, empty states with
 * actions, error states, "Undo" toasts instead of confirmations, contextual tips shown once,
 * folded settings / KartBox jargon, lap stepping.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { Lap, Track } from '@chrono/timing-core';

import { ThemeProvider, ToastProvider } from '@/design';
import i18n from '@/i18n';
import type { StoredSession } from '@/services/contracts';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/stores/settings';

import { flushPendingDeletes, resetPendingDeletes } from '../common/pendingDeletes';
import { Tip, TIP_IDS } from '../common/Tip';
import { HomeScreen } from '../home/HomeScreen';
import { SessionDetailScreen } from '../sessions/SessionDetailScreen';
import { SessionsScreen } from '../sessions/SessionsScreen';
import { SummaryScreen } from '../sessions/SummaryScreen';
import { KartBoxScreen } from '../settings/KartBoxScreen';
import { KartsScreen } from '../settings/KartsScreen';
import { SettingsScreen } from '../settings/SettingsScreen';
import { TrackDetailScreen } from '../tracks/TrackDetailScreen';
import { TracksScreen } from '../tracks/TracksScreen';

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
jest.mock('expo-speech', () => ({ speak: jest.fn() }));
jest.mock('react-native-gesture-handler', () => ({}));

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: {
    push: (...a: unknown[]) => mockPush(...a),
    replace: (...a: unknown[]) => mockReplace(...a),
    back: (...a: unknown[]) => mockBack(...a),
  },
  useFocusEffect: (cb: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require('react') as typeof import('react');
    useEffect(cb, [cb]);
  },
}));

const mockPerm = { granted: false, canAskAgain: true };
const mockRequest = jest.fn(async () => ({ granted: true, canAskAgain: true }));
jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: jest.fn(async () => ({ ...mockPerm })),
  requestForegroundPermissionsAsync: () => mockRequest(),
  getLastKnownPositionAsync: jest.fn(async () => null),
}));

const mockBox = {
  connected: false,
  state: 'idle',
  status: null as null | { batteryPct: number; charging: boolean; batteryMv: number },
  lowBattery: false,
  name: null as string | null,
  deviceId: null as string | null,
  info: null,
  protocolVersion: null,
  reconnectAttempt: 0,
  error: null as string | null,
  firmware: { path: 'upToDate', current: '1.0.0', latest: '1.0.0', steps: [] },
  client: { forget: jest.fn(), disconnect: jest.fn(), setRate: jest.fn(), setImu: jest.fn() },
};
const mockScan = {
  scanning: false,
  devices: [],
  error: null as string | null,
  start: jest.fn(),
  stop: jest.fn(),
};
jest.mock('@/services/ble/hooks', () => ({
  useKartBox: () => mockBox,
  useKartBoxScan: () => mockScan,
}));
jest.mock('@/services/gps/hooks', () => ({
  useGpsStatus: () => ({
    running: false,
    active: null,
    fallback: false,
    fallbackCount: 0,
    status: { kind: 'phone', state: 'idle', rateHz: 0, quality: 'none', hAcc: null, sats: null },
    sources: {},
  }),
}));
jest.mock('@/data', () => ({ clearAll: jest.fn(), getDatabase: jest.fn() }));
jest.mock('@/features/sessions/useImportFile', () => ({ useImportFile: () => jest.fn() }));
jest.mock('@/features/charts/Charts', () => ({
  LineChart: () => null,
  FrictionCircle: () => null,
}));
jest.mock('@/features/map/TrackMap', () => ({ TrackMap: () => null }));
jest.mock('@/features/share/ShareSheet', () => ({ ShareSheet: () => null }));
jest.mock('@/features/share/actions', () => ({
  exportAndShare: jest.fn(),
  shareBackup: jest.fn(),
}));
jest.mock('@/features/sessions/LapSwipe', () => {
  const actual = jest.requireActual('@/features/sessions/LapSwipe');
  return { ...actual, LapSwipe: ({ children }: { children: React.ReactNode }) => children };
});

// ---------------------------------------------------------------- fixtures
const mkLap = (n: number, timeMs: number): Lap => ({
  n,
  startT: n * 60000,
  endT: n * 60000 + timeMs,
  timeMs,
  distanceM: 900,
  sectorMs: [timeMs / 2, timeMs / 2],
  maxSpeed: 25,
  minSpeed: 8,
  valid: true,
  fixRange: [0, 1],
});
const session: StoredSession = {
  id: 's1',
  trackId: 't1',
  name: 'Matin',
  startedAt: 1_700_000_000_000,
  endedAt: 1_700_000_600_000,
  source: 'replay',
  lapCount: 3,
  bestLapMs: 50_000,
  theoreticalBestMs: 49_500,
  consistency: 92,
  setup: {},
  laps: [mkLap(1, 52_000), mkLap(2, 50_000), mkLap(3, 50_600)],
};
const track: Track = {
  id: 't1',
  name: 'Circuit test',
  start: { a: { lat: 0, lon: 0 }, b: { lat: 0, lon: 0.001 } },
  direction: 1,
  splits: [],
  source: 'user',
  createdAt: 0,
  updatedAt: 0,
};

type AnyFn = (...a: never[]) => Promise<unknown>;
const never = () => new Promise<never>(() => {});
const mockRepos = {
  sessions: {
    list: jest.fn<Promise<StoredSession[]>, unknown[]>(async () => []),
    get: jest.fn(async () => session),
    records: jest.fn(async () => [] as { trackId: string; sessionId: string; timeMs: number }[]),
    remove: jest.fn(async () => {}),
    rename: jest.fn(async () => {}),
    updateSetup: jest.fn(async () => {}),
    getFixes: jest.fn(async () => []),
    getImu: jest.fn(async () => []),
  },
  tracks: {
    list: jest.fn<Promise<Track[]>, unknown[]>(async () => []),
    get: jest.fn(async () => track),
    remove: jest.fn(async () => {}),
  },
  karts: {
    list: jest.fn(async () => [] as { id: string; name: string }[]),
    remove: jest.fn(async () => {}),
    upsert: jest.fn(async () => {}),
  },
  settings: {
    get: jest.fn(async (_k: string, d: unknown) => d),
    set: jest.fn(async () => {}),
  },
};
jest.mock('@/services/registry', () => ({
  getServices: () => ({ repos: mockRepos, newId: () => 'new-id' }),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 360, height: 780 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const renderScreen = (ui: React.ReactElement) =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider preference="dark">
        <ToastProvider>{ui}</ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );

const setSettings = (patch: Partial<typeof DEFAULT_SETTINGS>) =>
  useSettingsStore.setState({
    settings: { ...DEFAULT_SETTINGS, onboardingDone: true, ...patch },
    hydrated: true,
  });

beforeAll(async () => {
  await i18n.changeLanguage('fr');
});

beforeEach(() => {
  jest.clearAllMocks();
  resetPendingDeletes();
  // tips are tested on their own: keep the screens free of bubbles
  setSettings({ tipsEnabled: false });
  mockPerm.granted = false;
  mockPerm.canAskAgain = true;
  mockBox.connected = false;
  mockBox.state = 'idle';
  mockRepos.sessions.list.mockImplementation(async () => []);
  mockRepos.sessions.get.mockImplementation(async () => session);
  mockRepos.sessions.records.mockImplementation(async () => []);
  mockRepos.tracks.list.mockImplementation(async () => []);
  mockRepos.tracks.get.mockImplementation(async () => track);
  mockRepos.karts.list.mockImplementation(async () => []);
});

afterEach(() => resetPendingDeletes());

// ---------------------------------------------------------------- Home
describe('Home', () => {
  it('starts a session in 2 taps when the location explanation is needed', async () => {
    await renderScreen(<HomeScreen />);
    await screen.findByTestId('home-first-run');
    // tap 1
    await fireEvent.press(screen.getByTestId('home-start'));
    const allow = await screen.findByTestId('start-location-allow');
    expect(mockPush).not.toHaveBeenCalled();
    // tap 2 (then the system prompt)
    await fireEvent.press(allow);
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith({ pathname: '/live', params: {} }));
    expect(mockRequest).toHaveBeenCalled();
  });

  it('starts in 1 tap when the permission is already granted, with the chosen track', async () => {
    mockPerm.granted = true;
    mockRepos.tracks.list.mockImplementation(async () => [track]);
    await renderScreen(<HomeScreen />);
    expect(await screen.findByText('Circuit : détection auto')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-track-picker'));
    await fireEvent.press(await screen.findByTestId('home-track-t1'));
    expect(await screen.findByText('Circuit : Circuit test')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-start'));
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith({ pathname: '/live', params: { trackId: 't1' } }),
    );
    expect(screen.queryByTestId('start-location-allow')).toBeNull();
  });

  it('starts in 1 tap with a connected KartBox', async () => {
    mockBox.connected = true;
    mockBox.state = 'connected';
    await renderScreen(<HomeScreen />);
    await screen.findByTestId('home-first-run');
    expect(screen.getByText('KartBox connecté, prêt à chronométrer')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-start'));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith({ pathname: '/live', params: {} }));
  });

  it('greets the pilot, shows the first-run simulator card and the GPS status', async () => {
    setSettings({ tipsEnabled: false, profile: { ...DEFAULT_SETTINGS.profile, firstName: 'Léa' } });
    await renderScreen(<HomeScreen />);
    expect(await screen.findByText('Salut Léa !')).toBeTruthy();
    expect(screen.getByText(/l'autorisation sera demandée au départ/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-simulator'));
    expect(mockPush).toHaveBeenCalledWith('/simulator');
  });

  it('shows the last session and the track record instead of the first-run card', async () => {
    mockRepos.tracks.list.mockImplementation(async () => [track]);
    mockRepos.sessions.list.mockImplementation(async () => [session]);
    mockRepos.sessions.records.mockImplementation(async () => [
      { trackId: 't1', sessionId: 's1', timeMs: 50_000 },
    ]);
    await renderScreen(<HomeScreen />);
    expect(await screen.findByTestId('home-last-session')).toBeTruthy();
    expect(screen.getByTestId('home-track-record')).toBeTruthy();
    expect(screen.queryByTestId('home-first-run')).toBeNull();
    expect(screen.getByText('Prêt à rouler ?')).toBeTruthy();
  });
});

// ---------------------------------------------------------------- Tip
describe('Tip', () => {
  it('shows once per id, is closable and marks itself as seen', async () => {
    setSettings({ tipsEnabled: true, tipsSeen: {} });
    const first = await renderScreen(<Tip id={TIP_IDS.homeStart} text="Astuce test" />);
    expect(screen.getByTestId('tip-home-start')).toBeTruthy();
    await waitFor(() =>
      expect(useSettingsStore.getState().settings.tipsSeen['home-start']).toBe(true),
    );
    await fireEvent.press(screen.getByTestId('tip-home-start-close'));
    expect(screen.queryByTestId('tip-home-start')).toBeNull();
    await first.unmount();
    // next time: not shown again
    await renderScreen(<Tip id={TIP_IDS.homeStart} text="Astuce test" />);
    expect(screen.queryByTestId('tip-home-start')).toBeNull();
  });

  it('never shows when tips are switched off', async () => {
    setSettings({ tipsEnabled: false, tipsSeen: {} });
    await renderScreen(<Tip id={TIP_IDS.sessionLap} text="Astuce test" />);
    expect(screen.queryByTestId('tip-session-lap')).toBeNull();
    expect(useSettingsStore.getState().settings.tipsSeen['session-lap']).toBeUndefined();
  });

  it('appears on Home above Start the first time', async () => {
    setSettings({ tipsEnabled: true, tipsSeen: {} });
    await renderScreen(<HomeScreen />);
    expect(await screen.findByTestId('tip-home-start')).toBeTruthy();
  });
});

// ---------------------------------------------------------------- Sessions
describe('Sessions', () => {
  it('shows a skeleton while loading', async () => {
    mockRepos.sessions.list.mockImplementation(never as AnyFn as never);
    await renderScreen(<SessionsScreen />);
    expect(screen.getByTestId('sessions-skeleton')).toBeTruthy();
  });

  it('empty state starts a real session or the simulator', async () => {
    mockPerm.granted = true;
    await renderScreen(<SessionsScreen />);
    expect(await screen.findByText('Lancer ma première session')).toBeTruthy();
    await fireEvent.press(screen.getByText('Lancer ma première session'));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith({ pathname: '/live', params: {} }));
    await fireEvent.press(screen.getByTestId('sessions-empty-simulator'));
    expect(mockPush).toHaveBeenCalledWith('/simulator');
  });

  it('shows the cause and a retry button when reading fails', async () => {
    mockRepos.sessions.list.mockImplementation(async () => {
      throw new Error('db');
    });
    await renderScreen(<SessionsScreen />);
    expect(await screen.findByText('Lecture impossible')).toBeTruthy();
    mockRepos.sessions.list.mockImplementation(async () => [session]);
    await fireEvent.press(screen.getByText('Réessayer'));
    expect(await screen.findByTestId('sessions-card-s1')).toBeTruthy();
  });
});

// ---------------------------------------------------------------- Session detail
describe('Session detail', () => {
  it('shows a skeleton, then actions on top and lap stepping', async () => {
    let resolve: (s: StoredSession) => void = () => {};
    mockRepos.sessions.get.mockImplementation(
      () => new Promise<StoredSession>((r) => (resolve = r)) as never,
    );
    await renderScreen(<SessionDetailScreen id="s1" />);
    expect(screen.getByTestId('session-detail-skeleton')).toBeTruthy();
    await act(async () => resolve(session));
    expect(await screen.findByTestId('session-actions')).toBeTruthy();
    expect(screen.getByTestId('session-share')).toBeTruthy();
    // export / rename / delete live in the actions sheet
    await fireEvent.press(screen.getByTestId('session-more'));
    expect(await screen.findByTestId('session-export')).toBeTruthy();
    expect(screen.getByTestId('session-rename')).toBeTruthy();
    expect(screen.getByTestId('session-delete')).toBeTruthy();
    // best lap (2) selected by default; next → 3, previous twice → 1
    expect(screen.getByText('Tour 2')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('session-lap-next'));
    expect(screen.getByText('Tour 3')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('session-lap-prev'));
    await fireEvent.press(screen.getByTestId('session-lap-prev'));
    expect(screen.getByText('Tour 1')).toBeTruthy();
  });

  it('deletes with an Undo toast: undo keeps the session', async () => {
    await renderScreen(<SessionDetailScreen id="s1" />);
    await fireEvent.press(await screen.findByTestId('session-more'));
    await fireEvent.press(await screen.findByTestId('session-delete'));
    expect(mockBack).toHaveBeenCalled();
    expect(screen.getByTestId('toast')).toBeTruthy();
    expect(screen.getByText('« Matin » supprimée')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('toast-action'));
    await flushPendingDeletes();
    expect(mockRepos.sessions.remove).not.toHaveBeenCalled();
  });

  it('deletes for real when the toast expires', async () => {
    await renderScreen(<SessionDetailScreen id="s1" />);
    await fireEvent.press(await screen.findByTestId('session-more'));
    await fireEvent.press(await screen.findByTestId('session-delete'));
    expect(mockRepos.sessions.remove).not.toHaveBeenCalled();
    await flushPendingDeletes();
    expect(mockRepos.sessions.remove).toHaveBeenCalledWith('s1');
  });
});

// ---------------------------------------------------------------- Summary
describe('Summary', () => {
  it('shows a skeleton while loading and keeps the setup notes folded', async () => {
    let resolve: (s: StoredSession) => void = () => {};
    mockRepos.sessions.get.mockImplementation(
      () => new Promise<StoredSession>((r) => (resolve = r)) as never,
    );
    await renderScreen(<SummaryScreen id="s1" />);
    expect(screen.getByTestId('summary-skeleton')).toBeTruthy();
    await act(async () => resolve(session));
    expect(await screen.findByTestId('summary-open-analysis')).toBeTruthy();
    expect(screen.getByText('Ajouter des réglages')).toBeTruthy();
    expect(screen.queryByTestId('setup-form')).toBeNull();
    expect(screen.getByTestId('summary-laps').props.accessibilityLabel).toMatch(/3\/3/);
    await fireEvent.press(screen.getByTestId('summary-done'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  });
});

// ---------------------------------------------------------------- Tracks
describe('Tracks', () => {
  it('shows a skeleton while loading', async () => {
    mockRepos.tracks.list.mockImplementation(never as AnyFn as never);
    await renderScreen(<TracksScreen />);
    expect(screen.getByTestId('tracks-skeleton')).toBeTruthy();
  });

  it('empty state: create on the map or ride a lap', async () => {
    mockPerm.granted = true;
    await renderScreen(<TracksScreen />);
    await fireEvent.press(await screen.findByTestId('tracks-create'));
    expect(mockPush).toHaveBeenCalledWith('/track/edit');
    await fireEvent.press(screen.getByTestId('tracks-empty-ride'));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith({ pathname: '/live', params: {} }));
  });

  it('track detail deletes with an Undo toast and hides the track from the list', async () => {
    mockRepos.tracks.list.mockImplementation(async () => [track]);
    await renderScreen(<TrackDetailScreen id="t1" />);
    await fireEvent.press(await screen.findByTestId('track-delete'));
    expect(screen.getByText('Circuit « Circuit test » supprimé')).toBeTruthy();
    await renderScreen(<TracksScreen />);
    await screen.findByTestId('tracks-empty');
    expect(screen.queryByTestId('tracks-item-t1')).toBeNull();
    await flushPendingDeletes();
    expect(mockRepos.tracks.remove).toHaveBeenCalledWith('t1');
  });
});

// ---------------------------------------------------------------- Karts
describe('Karts', () => {
  it('deletes with Undo and restores the active kart', async () => {
    mockRepos.karts.list.mockImplementation(async () => [{ id: 'k1', name: 'Mon kart' }]);
    setSettings({ tipsEnabled: false, activeKartId: 'k1' });
    await renderScreen(<KartsScreen />);
    await fireEvent.press(await screen.findByTestId('karts-delete-k1'));
    expect(screen.queryByTestId('karts-item-k1')).toBeNull();
    expect(useSettingsStore.getState().settings.activeKartId).toBeNull();
    await fireEvent.press(screen.getByTestId('toast-action'));
    expect(await screen.findByTestId('karts-item-k1')).toBeTruthy();
    await waitFor(() => expect(useSettingsStore.getState().settings.activeKartId).toBe('k1'));
    await flushPendingDeletes();
    expect(mockRepos.karts.remove).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------- Settings
describe('Settings', () => {
  it('folds advanced options and offers help rows', async () => {
    await renderScreen(<SettingsScreen />);
    expect(screen.queryByTestId('settings-min-lap')).toBeNull();
    await fireEvent.press(screen.getByTestId('settings-advanced'));
    expect(screen.getByTestId('settings-min-lap')).toBeTruthy();
    expect(screen.getByTestId('settings-map-tiles')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('settings-replay-onboarding'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/onboarding', params: { replay: '1' } });

    await act(async () => setSettings({ tipsEnabled: false, tipsSeen: { 'home-start': true } }));
    await fireEvent.press(screen.getByTestId('settings-tips-reset'));
    await waitFor(() => expect(useSettingsStore.getState().settings.tipsSeen).toEqual({}));
    expect(useSettingsStore.getState().settings.tipsEnabled).toBe(true);
  });

  it('edits the pilot profile', async () => {
    await renderScreen(<SettingsScreen />);
    expect(screen.getByText('Ajoute ton prénom')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('settings-profile'));
    await fireEvent.changeText(await screen.findByTestId('profile-first-name'), 'Léa');
    await fireEvent.press(screen.getByTestId('profile-level-regular'));
    await fireEvent.press(screen.getByTestId('profile-kart-twoStroke'));
    await fireEvent.press(screen.getByTestId('profile-save'));
    await waitFor(() =>
      expect(useSettingsStore.getState().settings.profile).toMatchObject({
        firstName: 'Léa',
        level: 'regular',
        kartType: 'twoStroke',
      }),
    );
    expect(await screen.findByText('Régulier · 2 temps')).toBeTruthy();
  });

  it('KartBox: a Bluetooth error is shown once, under the pairing button', async () => {
    mockBox.error = 'bluetoothOff';
    mockScan.error = 'bluetoothOff';
    await renderScreen(<KartBoxScreen />);
    expect(screen.getAllByText('Active le Bluetooth pour utiliser le boîtier.')).toHaveLength(1);
    expect(screen.getByTestId('kartbox-error')).toBeTruthy();
    // an error raised by the box alone (no scan error) is also shown once
    await screen.unmount();
    mockScan.error = null;
    await renderScreen(<KartBoxScreen />);
    expect(screen.getAllByText('Active le Bluetooth pour utiliser le boîtier.')).toHaveLength(1);
    mockBox.error = null;
  });

  it('KartBox: technical settings are folded under Advanced', async () => {
    mockBox.connected = true;
    mockBox.state = 'connected';
    mockBox.deviceId = 'box1';
    await renderScreen(<KartBoxScreen />);
    expect(screen.queryByTestId('kartbox-rate')).toBeNull();
    expect(screen.getByTestId('kartbox-disconnect')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('kartbox-advanced'));
    expect(screen.getByTestId('kartbox-rate')).toBeTruthy();
    expect(screen.getByText('Satellites utilisés')).toBeTruthy();
    mockBox.deviceId = null;
  });
});
