/**
 * Accessibility audit (qa) of the onboarding and account screens, on the rendered tree:
 *  - every touch target offers at least 44 x 44 pt (size + hitSlop), whatever the component;
 *  - every touch target has a name for the screen reader (label or text inside);
 *  - every onboarding step starts with a header, the progress is announced (live region);
 *  - the refusal note is announced.
 * Walks the HOST tree: anything with a responder (Pressable, PressableScale, Switch…) counts.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, StyleSheet, Text, type ViewStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider, ToastProvider } from '@/design';
import i18n from '@/i18n';
import { setAuthService } from '@/services/auth';
import type {
  AuthService,
  AuthState,
  OnboardingState,
  OnboardingStep,
  SyncService,
} from '@/services/contracts';
import { createDisabledSyncService, setSyncService } from '@/services/sync';
import { mergeSettings, useSettingsStore } from '@/stores/settings';

import { AccountSection } from '../auth/AccountSection';
import { AuthPanel } from '../auth/AuthPanel';
import { DeleteAccountSheet } from '../auth/DeleteAccountSheet';
import { KartBoxPairingGuide } from '../onboarding/KartBoxPairingGuide';
import { LiveTour } from '../onboarding/LiveTour';
import * as M from '../onboarding/machine';
import { OnboardingScreen } from '../onboarding/OnboardingScreen';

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
jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({}),
  useFocusEffect: (cb: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require('react') as typeof import('react');
    useEffect(cb, [cb]);
  },
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => {}),
}));
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: false })),
  getBackgroundPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true })),
  requestBackgroundPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true })),
  getLastKnownPositionAsync: jest.fn(async () => null),
  getCurrentPositionAsync: jest.fn(async () => null),
}));

// rendering whole screens under the full parallel run can exceed the 5 s default
jest.setTimeout(30_000);

const store = new Map<string, string>();
const mockServices = {
  kartbox: {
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
  },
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
      list: jest.fn(async () => [
        {
          id: 't1',
          name: 'Circuit des Tests',
          start: { a: { lat: 45, lon: 5 }, b: { lat: 45, lon: 5.0002 } },
          direction: 1,
          splits: [],
          source: 'user',
          createdAt: 0,
          updatedAt: 0,
        },
      ]),
      get: jest.fn(async () => null),
      upsert: jest.fn(async () => {}),
    },
  },
};
jest.mock('@/services/registry', () => ({ getServices: () => mockServices }));

// ---------------------------------------------------------------- audit helpers
/** Host node of the RNTL 14 tree (test-renderer), structurally. */
interface Node {
  type: unknown;
  props: Record<string, any>;
  children: (Node | string)[];
}
const asNode = (x: unknown) => x as Node;

function findAll(root: Node, pred: (n: Node) => boolean): Node[] {
  const out: Node[] = [];
  const walk = (n: Node | string) => {
    if (typeof n === 'string') return;
    if (pred(n)) out.push(n);
    for (const c of n.children) walk(c);
  };
  walk(root);
  return out;
}
const MIN = 44;
type Slop = number | { top?: number; bottom?: number; left?: number; right?: number } | undefined;

const slopOf = (s: Slop) =>
  typeof s === 'number'
    ? { v: 2 * s, h: 2 * s }
    : { v: (s?.top ?? 0) + (s?.bottom ?? 0), h: (s?.left ?? 0) + (s?.right ?? 0) };

const num = (x: unknown) => (typeof x === 'number' ? x : undefined);

const nameOf = (n: Node): string =>
  n.props.testID ?? n.props.accessibilityLabel ?? `<${String(n.type)}>`;

/** Visible text inside a node (what a screen reader reads when there is no label). */
function textInside(n: Node): string {
  const parts: string[] = [];
  const walk = (x: Node | string) => {
    if (typeof x === 'string') parts.push(x);
    else for (const c of x.children) walk(c);
  };
  walk(n);
  return parts.join('').trim();
}

function touchTargets(root: Node): Node[] {
  return findAll(
    root,
    (n) =>
      typeof n.type === 'string' &&
      (typeof n.props.onClick === 'function' ||
        typeof n.props.onResponderRelease === 'function' ||
        typeof n.props.onValueChange === 'function') &&
      // gesture zones (PanResponder views: Sheet handle) are not tap targets
      (n.props.accessible === true || n.props.accessibilityRole != null) &&
      n.props.accessibilityElementsHidden !== true,
  );
}

/** Problems of every touch target under `root`: size < 44 pt or no accessible name. */
function audit(root: Node): string[] {
  const problems: string[] = [];
  const all = touchTargets(root);
  if (all.length === 0) problems.push('no touch target found (audit broken?)');
  for (const n of all) {
    const style = (StyleSheet.flatten(n.props.style) ?? {}) as ViewStyle;
    const slop = slopOf(n.props.hitSlop as Slop);
    const fill =
      style.position === 'absolute' && style.top === 0 && style.bottom === 0 && style.left === 0;
    if (fill) continue; // full-screen backdrop
    const h = num(style.height) ?? num(style.minHeight);
    const w = num(style.width) ?? num(style.minWidth);
    const block = style.alignSelf === 'stretch' || style.flex != null || style.flexGrow != null;
    if (h === undefined) problems.push(`${nameOf(n)}: no height (cannot prove 44 pt)`);
    else if (h + slop.v < MIN) problems.push(`${nameOf(n)}: height ${h}+${slop.v} < ${MIN}`);
    if (w !== undefined && !block && w + slop.h < MIN)
      problems.push(`${nameOf(n)}: width ${w}+${slop.h} < ${MIN}`);
    const label = n.props.accessibilityLabel ?? textInside(n);
    if (!label) problems.push(`${nameOf(n)}: no accessible name`);
  }
  return problems;
}

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const wrap = (ui: React.ReactElement) =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider forceScheme="dark">
        <ToastProvider>{ui}</ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );

function authService(state: AuthState): AuthService {
  const no = () => Promise.reject(new Error('not in this test'));
  return {
    configured: true,
    getState: () => state,
    onChange: () => () => {},
    signUpWithEmail: no,
    signInWithEmail: no,
    sendMagicLink: no,
    resendVerification: no,
    sendPasswordReset: no,
    updatePassword: no,
    reauthenticate: no,
    signInWithGoogle: no,
    signInWithApple: no,
    isAppleAvailable: () => Promise.resolve(false),
    handleDeepLink: () => Promise.resolve('ignored'),
    signOut: () => Promise.resolve(),
    deleteAccount: no,
  };
}

function storedAt(step: OnboardingStep, data: OnboardingState['data'] = {}): OnboardingState {
  return { ...M.initial('full', 1), step, data };
}

const settle = async () => {
  for (let i = 0; i < 4; i++) await act(async () => {});
};

beforeAll(async () => {
  await i18n.changeLanguage('fr');
});

beforeEach(() => {
  store.clear();
  setAuthService(null);
  setSyncService(null);
  useSettingsStore.setState({ settings: mergeSettings({}), hydrated: true });
});

describe('the audit itself', () => {
  it('flags a small target without slop and a target without a name', async () => {
    await wrap(
      <>
        <Pressable testID="tiny" style={{ height: 24, width: 24 }} onPress={() => {}}>
          <Text>x</Text>
        </Pressable>
        <Pressable testID="ok" style={{ height: 24, width: 24 }} hitSlop={10} onPress={() => {}}>
          <Text>y</Text>
        </Pressable>
        <Pressable testID="mute" style={{ minHeight: 48 }} onPress={() => {}} />
      </>,
    );
    expect(audit(asNode(screen.root))).toEqual([
      'tiny: height 24+0 < 44',
      'tiny: width 24+0 < 44',
      'mute: no accessible name',
    ]);
  });
});

// ---------------------------------------------------------------- onboarding
const STEPS: { step: OnboardingStep; data?: OnboardingState['data']; root: string }[] = [
  { step: 'welcome', root: 'onboarding-slides' },
  { step: 'profile', root: 'onboarding-profile' },
  { step: 'permissions', root: 'onboarding-permissions-location' },
  { step: 'permissions', data: { source: 'kartbox' }, root: 'onboarding-permissions-location' },
  { step: 'hardware', root: 'onboarding-hardware' },
  { step: 'track', root: 'onboarding-track' },
  { step: 'trial', root: 'onboarding-trial' },
  { step: 'done', root: 'onboarding-done' },
];

describe('onboarding: touch targets, names, headers, progress', () => {
  it.each(STEPS)('$step ($root)', async ({ step, data, root }) => {
    store.set(M.ONBOARDING_STATE_KEY, JSON.stringify(storedAt(step, data)));
    await wrap(<OnboardingScreen />);
    await screen.findByTestId(root);
    await settle();
    const scr = screen.getByTestId('onboarding-screen');
    expect(audit(asNode(scr))).toEqual([]);
    // a header names the step for the screen reader
    expect(screen.getAllByRole('header').length).toBeGreaterThan(0);
    // "Step n of 7" is announced when it changes
    const progress = screen.getByTestId('onboarding-progress');
    expect(progress.props.accessibilityLiveRegion).toBe('polite');
    expect(progress.props.accessibilityLabel).toMatch(/\d+.*\d+/);
  });

  it('permission screens one after the other (location → screen off → background) keep 44 pt', async () => {
    store.set(M.ONBOARDING_STATE_KEY, JSON.stringify(storedAt('permissions')));
    await wrap(<OnboardingScreen />);
    await fireEvent.press(await screen.findByTestId('onboarding-location-allow'));
    await settle();
    // refused: the note is announced on the next screen
    const note = await screen.findByTestId('onboarding-note');
    expect(note.props.accessibilityLiveRegion).toBe('polite');
    expect(audit(asNode(screen.getByTestId('onboarding-screen')))).toEqual([]);
    await fireEvent(screen.getByTestId('onboarding-screen-off'), 'valueChange', true);
    await fireEvent.press(screen.getByTestId('onboarding-permissions-next'));
    await screen.findByTestId('onboarding-background');
    expect(audit(asNode(screen.getByTestId('onboarding-screen')))).toEqual([]);
  });

  it('hardware: guided pairing and mount tips', async () => {
    await wrap(<KartBoxPairingGuide testID="pairing" onDone={() => {}} />);
    await settle();
    expect(audit(asNode(screen.root))).toEqual([]);
  });

  it("what's new", async () => {
    useSettingsStore.setState({
      settings: mergeSettings({ onboardingDone: true, whatsNewSeen: null }),
      hydrated: true,
    });
    await wrap(<OnboardingScreen />);
    await screen.findByTestId('onboarding-whats-new');
    await settle();
    expect(audit(asNode(screen.getByTestId('onboarding-screen')))).toEqual([]);
    expect(screen.getAllByRole('header').length).toBeGreaterThan(0);
  });

  it('Live tour bubbles', async () => {
    await wrap(<LiveTour forceVisible />);
    expect(audit(asNode(screen.root))).toEqual([]);
    expect(screen.getAllByRole('header').length).toBe(1);
  });
});

// ---------------------------------------------------------------- account
describe('account: touch targets and names', () => {
  it('chooser (onboarding context) and e-mail form', async () => {
    setAuthService(authService({ status: 'signedOut' }));
    await wrap(<AuthPanel context="onboarding" onDone={() => {}} />);
    await settle();
    expect(audit(asNode(screen.root))).toEqual([]);
    await fireEvent.press(screen.getByTestId('auth-email'));
    await screen.findByTestId('auth-email-form');
    expect(audit(asNode(screen.root))).toEqual([]);
  });

  it('"check your inbox"', async () => {
    setAuthService(authService({ status: 'pendingVerification', email: 'p@x.fr' }));
    await wrap(<AuthPanel context="settings" onDone={() => {}} />);
    await screen.findByTestId('auth-inbox');
    expect(audit(asNode(screen.root))).toEqual([]);
  });

  it('account block signed in, and the deletion sheet', async () => {
    setAuthService(
      authService({
        status: 'signedIn',
        user: { id: 'u', email: 'p@x.fr', emailVerified: true, providers: ['email'], createdAt: 0 },
      }),
    );
    const status = { state: 'idle', lastSyncedAt: 1, pending: 0 } as const;
    const sync: SyncService = {
      ...createDisabledSyncService(),
      getStatus: () => status,
      localOnlyCount: async () => ({ sessions: 2, tracks: 0 }),
    };
    setSyncService(sync);
    await wrap(<AccountSection />);
    await screen.findByTestId('account-import');
    expect(audit(asNode(screen.root))).toEqual([]);
  });

  it('deletion sheet', async () => {
    await wrap(<DeleteAccountSheet visible onClose={() => {}} onDeleted={() => {}} />);
    await settle();
    expect(audit(asNode(screen.root))).toEqual([]);
  });
});
