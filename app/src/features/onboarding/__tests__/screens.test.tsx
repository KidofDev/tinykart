/**
 * Onboarding screens with stubbed services: full run without account, resume after a restart,
 * skipping every step, "what's new", permission refusal, account step when configured, replay,
 * guided KartBox pairing, track detection and the Live tour.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { Track } from '@chrono/timing-core';

import i18n from '@/i18n';
import { setAuthService } from '@/services/auth';
import type { AuthService, OnboardingState } from '@/services/contracts';
import { mergeSettings, useSettingsStore, type AppSettings } from '@/stores/settings';

import { KartBoxPairingGuide } from '../KartBoxPairingGuide';
import { LiveTour, TOUR_TIPS } from '../LiveTour';
import * as M from '../machine';
import { OnboardingScreen } from '../OnboardingScreen';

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
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: {
    replace: (...a: unknown[]) => mockReplace(...a),
    push: (...a: unknown[]) => mockPush(...a),
    back: jest.fn(),
  },
  useLocalSearchParams: () => ({}),
  useFocusEffect: (cb: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require('react') as typeof import('react');
    useEffect(cb, [cb]);
  },
}));

const mockLocation = {
  granted: true,
  canAskAgain: true,
  position: null as { coords: { latitude: number; longitude: number } } | null,
};
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(async () => ({
    granted: mockLocation.granted,
    canAskAgain: mockLocation.canAskAgain,
  })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({
    granted: mockLocation.granted,
    canAskAgain: mockLocation.canAskAgain,
  })),
  getBackgroundPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true })),
  requestBackgroundPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true })),
  getLastKnownPositionAsync: jest.fn(async () => mockLocation.position),
  getCurrentPositionAsync: jest.fn(async () => mockLocation.position),
}));

/** Only the props contract of the auth agent's panel matters here. */
jest.mock('@/features/auth/AuthPanel', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable, Text } = require('react-native') as typeof import('react-native');
  return {
    AuthPanel: ({ onDone }: { onDone: (r: 'signedIn' | 'skipped') => void }) => (
      <>
        <Pressable testID="mock-auth-signed-in" onPress={() => onDone('signedIn')}>
          <Text>in</Text>
        </Pressable>
        <Pressable testID="mock-auth-skip" onPress={() => onDone('skipped')}>
          <Text>skip</Text>
        </Pressable>
      </>
    ),
  };
});

// ---------------------------------------------------------------- services
const store = new Map<string, string>();
const kartbox = {
  ensureReady: jest.fn(async () => true),
  scan: jest.fn((onFound: (b: { id: string; name: string; rssi: number | null }) => void) => {
    onFound({ id: 'box1', name: 'KartBox 42', rssi: -50 });
    return () => {};
  }),
  connect: jest.fn(async () => null),
  onStatus: jest.fn((cb: (s: { batteryPct: number; charging: boolean }) => void) => {
    cb({ batteryPct: 80, charging: false });
    return () => {};
  }),
};
const track: Track = {
  id: 't1',
  name: 'Circuit des Tests',
  start: { a: { lat: 45, lon: 5 }, b: { lat: 45, lon: 5.0002 } },
  direction: 1,
  splits: [],
  source: 'user',
  createdAt: 0,
  updatedAt: 0,
} as Track;
const tracksList: Track[] = [];
const mockServices = {
  kartbox,
  repos: {
    settings: {
      get: jest.fn(async <T,>(key: string, fallback: T): Promise<T> => {
        const v = store.get(key);
        return v === undefined ? fallback : (JSON.parse(v) as T);
      }),
      set: jest.fn(async (key: string, value: unknown) => {
        store.set(key, JSON.stringify(value));
      }),
    },
    tracks: {
      list: jest.fn(async () => tracksList),
      get: jest.fn(async (id: string) => tracksList.find((t) => t.id === id) ?? null),
      upsert: jest.fn(async () => {}),
    },
  },
};
jest.mock('@/services/registry', () => ({ getServices: () => mockServices }));

const stored = (): OnboardingState | null => {
  const v = store.get(M.ONBOARDING_STATE_KEY);
  return v ? (JSON.parse(v) as OnboardingState) : null;
};
const settings = () => useSettingsStore.getState().settings;

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const renderUi = (ui: React.ReactElement) =>
  render(<SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>);

function setSettings(patch: Partial<AppSettings>) {
  useSettingsStore.setState({ settings: mergeSettings(patch), hydrated: true });
}

beforeAll(async () => {
  await i18n.changeLanguage('fr');
});

beforeEach(() => {
  jest.clearAllMocks();
  store.clear();
  tracksList.length = 0;
  mockLocation.granted = true;
  mockLocation.canAskAgain = true;
  mockLocation.position = null;
  setAuthService(null);
  setSettings({});
});

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const pressWhen = async (id: string) => fireEvent.press(await screen.findByTestId(id));
const progress = () => screen.getByTestId('onboarding-progress');

describe('OnboardingScreen', () => {
  it('new user without account backend: welcome then profile (account step skipped), 7 steps', async () => {
    await renderUi(<OnboardingScreen />);
    expect(await screen.findByTestId('onboarding-slide-1')).toBeTruthy();
    expect(progress()).toHaveTextContent('Étape 1 sur 7');
    expect(screen.queryByTestId('onboarding-back')).toBeNull();
    // "Start" is visible on every slide
    await press('onboarding-next');
    expect(screen.getByTestId('onboarding-skip-intro')).toBeTruthy();
    await press('onboarding-skip-intro');

    expect(await screen.findByTestId('onboarding-profile')).toBeTruthy();
    expect(progress()).toHaveTextContent('Étape 2 sur 7');
    expect(stored()?.step).toBe('profile');

    await fireEvent.changeText(screen.getByTestId('onboarding-profile-name'), ' Léa ');
    await press('onboarding-level-advanced');
    await press('onboarding-kart-twoStroke');
    await fireEvent.changeText(screen.getByTestId('onboarding-profile-category'), 'X30 Senior');
    await press('onboarding-units-mph');
    const before = Date.now();
    await press('onboarding-profile-next');
    expect(await screen.findByTestId('onboarding-permissions-location')).toBeTruthy();
    expect(settings().profile).toMatchObject({
      firstName: 'Léa',
      level: 'advanced',
      kartType: 'twoStroke',
      category: 'X30 Senior',
    });
    expect(settings().profile.updatedAt).toBeGreaterThanOrEqual(before);
    expect(settings().units).toBe('mph');
    expect(stored()).toMatchObject({ step: 'permissions', completed: ['welcome', 'profile'] });
  });

  it('resumes at the stored step after a restart', async () => {
    const s: OnboardingState = {
      ...M.initial('full', 1),
      step: 'trial',
      completed: ['welcome', 'profile'],
      data: { source: 'phone', trialDone: true },
    };
    store.set(M.ONBOARDING_STATE_KEY, JSON.stringify(s));
    await renderUi(<OnboardingScreen />);
    expect(await screen.findByTestId('onboarding-trial')).toBeTruthy();
    expect(screen.getByTestId('onboarding-trial-done')).toBeTruthy();
    expect(progress()).toHaveTextContent('Étape 6 sur 7');
    // back works from a resumed run
    await press('onboarding-back');
    expect(await screen.findByTestId('onboarding-track')).toBeTruthy();
    await waitFor(() => expect(stored()?.step).toBe('track'));
  });

  it('every step can be skipped; the recap then closes the onboarding', async () => {
    await renderUi(<OnboardingScreen />);
    await screen.findByTestId('onboarding-slide-1');
    const ids = [
      'onboarding-profile',
      'onboarding-permissions-location',
      'onboarding-hardware',
      'onboarding-track',
      'onboarding-trial',
      'onboarding-done',
    ];
    for (const id of ids) {
      await press('onboarding-skip');
      expect(await screen.findByTestId(id)).toBeTruthy();
    }
    expect(screen.queryByTestId('onboarding-skip')).toBeNull();
    expect(stored()?.skipped).toEqual([
      'welcome',
      'profile',
      'permissions',
      'hardware',
      'track',
      'trial',
    ]);
    expect(screen.getByTestId('onboarding-recap-hardware')).toHaveTextContent(
      /À choisir plus tard/,
    );
    await press('onboarding-finish');
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(settings().onboardingDone).toBe(true);
    expect(settings().whatsNewSeen).toBe(M.WHATS_NEW_VERSION);
    expect(stored()?.finishedAt).toEqual(expect.any(Number));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('"Start my first real session" finishes and opens Live on the chosen track', async () => {
    tracksList.push(track);
    store.set(
      M.ONBOARDING_STATE_KEY,
      JSON.stringify({ ...M.initial('full', 1), step: 'done', data: { trackId: 't1' } }),
    );
    await renderUi(<OnboardingScreen />);
    expect(await screen.findByText('Circuit des Tests')).toBeTruthy();
    await press('onboarding-launch');
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith({ pathname: '/live', params: { trackId: 't1' } }),
    );
    expect(mockReplace).toHaveBeenCalledWith('/');
    expect(settings().onboardingDone).toBe(true);
  });

  it('recap rows reopen their step', async () => {
    store.set(M.ONBOARDING_STATE_KEY, JSON.stringify({ ...M.initial('full', 1), step: 'done' }));
    await renderUi(<OnboardingScreen />);
    await pressWhen('onboarding-recap-profile');
    expect(await screen.findByTestId('onboarding-profile')).toBeTruthy();
  });

  it('location refused: explained on the next screen with a settings button, run goes on', async () => {
    mockLocation.granted = false;
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    store.set(
      M.ONBOARDING_STATE_KEY,
      JSON.stringify({ ...M.initial('full', 1), step: 'permissions' }),
    );
    await renderUi(<OnboardingScreen />);
    await pressWhen('onboarding-location-allow');
    expect(await screen.findByTestId('onboarding-note')).toBeTruthy();
    expect(screen.getByTestId('onboarding-screen-off')).toBeTruthy();
    expect(screen.queryByTestId('onboarding-bluetooth')).toBeNull();
    await press('onboarding-open-settings');
    expect(open).toHaveBeenCalled();
    await press('onboarding-permissions-next');
    expect(await screen.findByTestId('onboarding-hardware')).toBeTruthy();
    // the note does not follow the pilot to the next steps
    expect(screen.queryByTestId('onboarding-note')).toBeNull();
    expect(settings().backgroundTracking).toBe(false);
  });

  it('KartBox already chosen: Bluetooth explanation before the system prompt', async () => {
    kartbox.ensureReady.mockResolvedValueOnce(false);
    store.set(
      M.ONBOARDING_STATE_KEY,
      JSON.stringify({ ...M.initial('full', 1), step: 'permissions', data: { source: 'kartbox' } }),
    );
    await renderUi(<OnboardingScreen />);
    await pressWhen('onboarding-location-allow');
    expect(await screen.findByTestId('onboarding-bluetooth')).toBeTruthy();
    expect(kartbox.ensureReady).not.toHaveBeenCalled();
    await press('onboarding-bluetooth-allow');
    expect(await screen.findByTestId('onboarding-note')).toHaveTextContent(/Bluetooth/);
    expect(kartbox.ensureReady).toHaveBeenCalledTimes(1);
  });

  it('with an account backend the account step comes second and signing in moves on', async () => {
    setAuthService({ configured: true } as unknown as AuthService);
    await renderUi(<OnboardingScreen />);
    await screen.findByTestId('onboarding-slide-1');
    expect(progress()).toHaveTextContent('Étape 1 sur 8');
    await press('onboarding-skip-intro');
    expect(await screen.findByTestId('mock-auth-signed-in')).toBeTruthy();
    await press('mock-auth-signed-in');
    expect(await screen.findByTestId('onboarding-profile')).toBeTruthy();
    expect(stored()?.completed).toContain('account');
  });

  it('"continue without account" marks the account step skipped', async () => {
    setAuthService({ configured: true } as unknown as AuthService);
    store.set(M.ONBOARDING_STATE_KEY, JSON.stringify({ ...M.initial('full', 1), step: 'account' }));
    await renderUi(<OnboardingScreen />);
    await pressWhen('mock-auth-skip');
    expect(await screen.findByTestId('onboarding-profile')).toBeTruthy();
    expect(stored()?.skipped).toContain('account');
  });

  it("existing user: what's new once, then marked as seen", async () => {
    setSettings({ onboardingDone: true });
    await renderUi(<OnboardingScreen />);
    expect(await screen.findByTestId('onboarding-whats-new')).toBeTruthy();
    // no account offer without backend
    expect(screen.queryByTestId('onboarding-whats-new-account')).toBeNull();
    await press('onboarding-whats-new-close');
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(settings().whatsNewSeen).toBe(M.WHATS_NEW_VERSION);
    expect(stored()).toMatchObject({ mode: 'whatsNew' });
  });

  it("what's new with accounts: sign up then the import screen", async () => {
    setAuthService({ configured: true } as unknown as AuthService);
    setSettings({ onboardingDone: true });
    await renderUi(<OnboardingScreen />);
    await pressWhen('onboarding-whats-new-account');
    await pressWhen('mock-auth-signed-in');
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/account/import'));
    expect(settings().whatsNewSeen).toBe(M.WHATS_NEW_VERSION);
  });

  it('nothing to show (done, finished run): marks what is new as seen and goes home', async () => {
    setSettings({ onboardingDone: true });
    store.set(M.ONBOARDING_STATE_KEY, JSON.stringify(M.finish(M.initial('full', 1), 2)));
    await renderUi(<OnboardingScreen />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(settings().whatsNewSeen).toBe(M.WHATS_NEW_VERSION);
  });

  it('replay restarts at welcome without erasing data', async () => {
    setSettings({
      onboardingDone: true,
      whatsNewSeen: M.WHATS_NEW_VERSION,
      profile: { firstName: 'Max', level: null, kartType: null, category: '', updatedAt: 5 },
    });
    store.set(M.ONBOARDING_STATE_KEY, JSON.stringify(M.finish(M.initial('full', 1), 2)));
    await renderUi(<OnboardingScreen replay />);
    expect(await screen.findByTestId('onboarding-slide-1')).toBeTruthy();
    expect(stored()).toMatchObject({ mode: 'full', step: 'welcome', finishedAt: null });
    expect(settings().profile.firstName).toBe('Max');
    await press('onboarding-skip-intro');
    expect(await screen.findByTestId('onboarding-profile-name')).toHaveProp('value', 'Max');
  });

  it('hardware: phone shows the mount tips and writes the preferred source', async () => {
    store.set(
      M.ONBOARDING_STATE_KEY,
      JSON.stringify({ ...M.initial('full', 1), step: 'hardware' }),
    );
    await renderUi(<OnboardingScreen />);
    await pressWhen('onboarding-source-phone');
    await press('onboarding-source-next');
    expect(await screen.findByTestId('onboarding-mount')).toBeTruthy();
    await press('onboarding-mount-next');
    expect(await screen.findByTestId('onboarding-track')).toBeTruthy();
    expect(settings().preferredSource).toBe('phone');
    expect(stored()?.data.source).toBe('phone');
  });

  it('hardware: KartBox leads to the guided pairing', async () => {
    store.set(
      M.ONBOARDING_STATE_KEY,
      JSON.stringify({ ...M.initial('full', 1), step: 'hardware' }),
    );
    await renderUi(<OnboardingScreen />);
    await pressWhen('onboarding-source-kartbox');
    await press('onboarding-source-next');
    await pressWhen('onboarding-pairing-search');
    await pressWhen('onboarding-pairing-box-box1');
    await pressWhen('onboarding-pairing-done');
    expect(await screen.findByTestId('onboarding-track')).toBeTruthy();
    expect(settings().preferredSource).toBe('kartbox');
    expect(stored()?.data.source).toBe('kartbox');
  });

  it('track: detected from the current position, confirmed in one tap', async () => {
    tracksList.push(track);
    mockLocation.position = { coords: { latitude: 45.0005, longitude: 5.0001 } };
    store.set(M.ONBOARDING_STATE_KEY, JSON.stringify({ ...M.initial('full', 1), step: 'track' }));
    await renderUi(<OnboardingScreen />);
    expect(await screen.findByTestId('onboarding-track-detected')).toHaveTextContent(
      /Circuit des Tests/,
    );
    await press('onboarding-track-confirm');
    await waitFor(() => expect(stored()?.step).toBe('trial'));
    expect(stored()?.data.trackId).toBe('t1');
  });

  it('track: without location, pick in the library or learn it on the first lap', async () => {
    mockLocation.granted = false;
    tracksList.push(track);
    store.set(M.ONBOARDING_STATE_KEY, JSON.stringify({ ...M.initial('full', 1), step: 'track' }));
    await renderUi(<OnboardingScreen />);
    expect(await screen.findByTestId('onboarding-track-why')).toBeTruthy();
    expect(screen.getByTestId('onboarding-track-item-t1')).toBeTruthy();
    await press('onboarding-track-create');
    expect(mockPush).toHaveBeenCalledWith('/track/edit');
    await press('onboarding-track-learn');
    await waitFor(() => expect(stored()?.step).toBe('trial'));
    expect(stored()?.data.trackId).toBeNull();
    expect(stored()?.completed).toContain('track');
  });

  it('trial: launches the demo in Live with the tour and remembers it', async () => {
    store.set(M.ONBOARDING_STATE_KEY, JSON.stringify({ ...M.initial('full', 1), step: 'trial' }));
    await renderUi(<OnboardingScreen />);
    await pressWhen('onboarding-trial-start');
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/live',
        params: { trackId: expect.any(String), tour: '1' },
      }),
    );
    expect(stored()?.data.trialDone).toBe(true);
    expect(await screen.findByTestId('onboarding-trial-next')).toBeTruthy();
  });
});

describe('KartBoxPairingGuide', () => {
  it('search, detect, connect, battery', async () => {
    const done = jest.fn();
    await renderUi(<KartBoxPairingGuide onDone={done} />);
    expect(screen.getByTestId('pairing-title')).toHaveTextContent('Allume ton KartBox');
    await press('pairing-search');
    expect(await screen.findByText('KartBox 42')).toBeTruthy();
    await press('pairing-box-box1');
    expect(await screen.findByText('Batterie : 80 %')).toBeTruthy();
    expect(kartbox.connect).toHaveBeenCalledWith('box1');
    await press('pairing-done');
    expect(done).toHaveBeenCalledWith({ boxId: 'box1', batteryPct: 80 });
  });

  it('Bluetooth refused: cause, settings button, retry', async () => {
    kartbox.ensureReady.mockResolvedValueOnce(false);
    jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await renderUi(<KartBoxPairingGuide onDone={jest.fn()} />);
    await press('pairing-search');
    expect(await screen.findByTestId('pairing-denied')).toBeTruthy();
    await press('pairing-settings');
    expect(Linking.openSettings).toHaveBeenCalled();
  });

  it('nothing found after the timeout: explains and retries', async () => {
    jest.useFakeTimers();
    try {
      kartbox.scan.mockImplementationOnce(() => () => {});
      await renderUi(<KartBoxPairingGuide onDone={jest.fn()} />);
      await press('pairing-search');
      await act(async () => {
        jest.advanceTimersByTime(16000);
      });
      expect(screen.getByTestId('pairing-not-found')).toBeTruthy();
      expect(screen.getByTestId('pairing-retry')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('connection failure: cause and fix', async () => {
    kartbox.connect.mockRejectedValueOnce(new Error('x'));
    await renderUi(<KartBoxPairingGuide onDone={jest.fn()} />);
    await press('pairing-search');
    await pressWhen('pairing-box-box1');
    expect(await screen.findByTestId('pairing-failed')).toBeTruthy();
  });

  it('"later" gives up without a box', async () => {
    const done = jest.fn();
    await renderUi(<KartBoxPairingGuide onDone={done} />);
    await press('pairing-later');
    expect(done).toHaveBeenCalledWith(null);
  });
});

describe('LiveTour', () => {
  it('renders nothing without tour=1', async () => {
    await renderUi(<LiveTour />);
    expect(screen.queryByTestId('live-tour')).toBeNull();
  });

  it('one bubble at a time, Next through all of them', async () => {
    await renderUi(<LiveTour forceVisible />);
    for (const tip of TOUR_TIPS) {
      expect(screen.getByTestId(`live-tour-${tip}`)).toBeTruthy();
      await press('live-tour-next');
    }
    expect(screen.queryByTestId('live-tour')).toBeNull();
  });

  it('Skip closes the tour', async () => {
    await renderUi(<LiveTour forceVisible />);
    await press('live-tour-skip');
    expect(screen.queryByTestId('live-tour')).toBeNull();
  });
});
