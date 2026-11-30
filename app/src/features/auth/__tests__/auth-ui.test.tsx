/** Account UI: hidden without backend, AuthPanel flows, account block, deletion, helpers. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider, ToastProvider } from '@/design';
import i18n from '@/i18n';
import { createOfflineAuthService, setAuthService } from '@/services/auth';
import {
  AuthError,
  type AuthService,
  type AuthState,
  type SyncService,
  type SyncStatus,
} from '@/services/contracts';
import { createDisabledSyncService, setSyncService } from '@/services/sync';

import { AccountSection } from '../AccountSection';
import { AuthPanel } from '../AuthPanel';
import { confirmWordMatches } from '../DeleteAccountSheet';
import { syncLines } from '../syncLabels';
import { isValidEmail, passwordIssue } from '../validation';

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
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn() },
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

function fakeAuth(initial: AuthState, over: Partial<AuthService> = {}) {
  let state = initial;
  const listeners = new Set<(s: AuthState) => void>();
  const svc: AuthService & { set(s: AuthState): void } = {
    ...createOfflineAuthService(),
    configured: true,
    getState: () => state,
    onChange: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    set(s) {
      state = s;
      listeners.forEach((l) => l(s));
    },
    ...over,
  };
  return svc;
}

const signedIn: AuthState = {
  status: 'signedIn',
  user: {
    id: 'u1',
    email: 'lea@exemple.fr',
    emailVerified: true,
    providers: ['email', 'google'],
    createdAt: 0,
  },
};

beforeAll(async () => {
  await i18n.changeLanguage('fr');
});
afterEach(() => {
  setAuthService(null);
  setSyncService(null);
  mockPush.mockReset();
});

describe('helpers', () => {
  it('validates e-mail and password live', () => {
    expect(isValidEmail('lea@exemple.fr')).toBe(true);
    expect(isValidEmail(' lea@exemple.fr ')).toBe(true);
    for (const bad of ['lea', 'lea@', 'lea@exemple', 'le a@x.fr', '@x.fr']) {
      expect(isValidEmail(bad)).toBe(false);
    }
    expect(passwordIssue('abc')).toEqual({ key: 'passwordShort', count: 5 });
    expect(passwordIssue('abcdefgh')).toEqual({ key: 'passwordWeak' });
    expect(passwordIssue('12345678')).toEqual({ key: 'passwordWeak' });
    expect(passwordIssue('pilote2026')).toBeNull();
  });

  it('confirmation word is case-insensitive and trimmed', () => {
    expect(confirmWordMatches(' supprimer ', 'SUPPRIMER')).toBe(true);
    expect(confirmWordMatches('SUPPRIME', 'SUPPRIMER')).toBe(false);
  });

  it('describes the sync status', () => {
    const t = i18n.getFixedT('fr', ['sync']);
    const s: SyncStatus = { state: 'idle', lastSyncedAt: 1_000_000, pending: 2 };
    expect(syncLines(s, 1_000_000 + 5 * 60_000, t)).toEqual({
      title: 'À jour',
      detail: 'Dernière synchro : il y a 5 min · 2 modifications en attente',
    });
    expect(
      syncLines(
        { state: 'error', error: 'sync:errors.network', lastSyncedAt: null, pending: 0 },
        0,
        t,
      ).title,
    ).toBe('Pas de connexion. La synchro reprendra toute seule.');
  });
});

describe('without backend (no .env)', () => {
  it('AccountSection renders nothing; AuthPanel offers to continue in onboarding', async () => {
    await wrap(<AccountSection />);
    expect(screen.queryByTestId('account-section')).toBeNull();
    expect(screen.queryByTestId('account-sign-in')).toBeNull();
    const onDone = jest.fn();
    await wrap(<AuthPanel context="onboarding" onDone={onDone} />);
    await fireEvent.press(screen.getByTestId('auth-skip'));
    expect(onDone).toHaveBeenCalledWith('skipped');
  });
});

describe('AuthPanel', () => {
  it('e-mail sign-up: live validation, then "check your inbox"', async () => {
    const signUpWithEmail = jest.fn(async () => ({ needsVerification: true }));
    setAuthService(fakeAuth({ status: 'signedOut' }, { signUpWithEmail }));
    const onDone = jest.fn();
    await wrap(<AuthPanel context="onboarding" onDone={onDone} />);
    expect(screen.getByTestId('auth-skip')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('auth-email'));

    await fireEvent.changeText(screen.getByTestId('auth-email-input'), 'lea@');
    await fireEvent(screen.getByTestId('auth-email-input'), 'blur');
    expect(screen.getByText(/Adresse incomplète/)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('auth-email-input'), 'lea@exemple.fr');
    expect(screen.queryByText(/Adresse incomplète/)).toBeNull();

    await fireEvent.changeText(screen.getByTestId('auth-password-input'), 'abcdefgh');
    expect(screen.getByText('Ajoute au moins une lettre et un chiffre.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('auth-password-input'), 'pilote2026');
    expect(screen.getByText('Mot de passe valide.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('auth-password-input-toggle'));
    expect(screen.getByLabelText('Masquer le mot de passe')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('auth-email-submit'));
    await waitFor(() => expect(screen.getByTestId('auth-inbox')).toBeTruthy());
    expect(signUpWithEmail).toHaveBeenCalledWith('lea@exemple.fr', 'pilote2026');
    expect(screen.getByText(/lea@exemple\.fr/)).toBeTruthy();
    expect(screen.getByText(/Renvoyer dans 60 s/)).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('sign-in error shows cause + fix; a later sign-in completes the panel', async () => {
    const auth = fakeAuth(
      { status: 'signedOut' },
      {
        signInWithEmail: jest.fn(async () => {
          throw new AuthError('invalidCredentials');
        }),
      },
    );
    setAuthService(auth);
    const onDone = jest.fn();
    await wrap(<AuthPanel context="settings" onDone={onDone} />);
    expect(screen.queryByTestId('auth-skip')).toBeNull();
    await fireEvent.press(screen.getByTestId('auth-email'));
    await fireEvent.press(screen.getByTestId('auth-email-switch'));
    await fireEvent.changeText(screen.getByTestId('auth-email-input'), 'lea@exemple.fr');
    await fireEvent.changeText(screen.getByTestId('auth-password-input'), 'x');
    await fireEvent.press(screen.getByTestId('auth-email-submit'));
    expect(await screen.findByText(/E-mail ou mot de passe incorrect/)).toBeTruthy();

    await act(async () => auth.set(signedIn));
    expect(onDone).toHaveBeenCalledWith('signedIn');
  });

  it('Google cancelled stays silent', async () => {
    const signInWithGoogle = jest.fn(async () => {
      throw new AuthError('cancelled');
    });
    setAuthService(fakeAuth({ status: 'signedOut' }, { signInWithGoogle }));
    const onDone = jest.fn();
    await wrap(<AuthPanel context="onboarding" onDone={onDone} />);
    await fireEvent.press(screen.getByTestId('auth-google'));
    await waitFor(() => expect(signInWithGoogle).toHaveBeenCalled());
    expect(screen.queryByTestId('auth-error')).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe('AccountSection', () => {
  it('signed out: one button to the account screen', async () => {
    setAuthService(fakeAuth({ status: 'signedOut' }));
    await wrap(<AccountSection />);
    await fireEvent.press(screen.getByTestId('account-sign-in'));
    expect(mockPush).toHaveBeenCalledWith('/account');
  });

  it('signed in: status, import offer, sync now, delete with typed confirmation', async () => {
    const deleteAccount = jest.fn(async () => {});
    setAuthService(fakeAuth(signedIn, { deleteAccount }));
    const syncNow = jest.fn(async () => {});
    const status: SyncStatus = { state: 'idle', lastSyncedAt: Date.now(), pending: 0 };
    const sync: SyncService = {
      ...createDisabledSyncService(),
      getStatus: () => status,
      localOnlyCount: async () => ({ sessions: 3, tracks: 1 }),
      syncNow,
    };
    setSyncService(sync);
    await wrap(<AccountSection />);
    expect(screen.getByText('lea@exemple.fr')).toBeTruthy();
    expect(screen.getByText('Via e-mail, Google')).toBeTruthy();
    expect(screen.getByText('À jour')).toBeTruthy();
    expect(await screen.findByText('3 sessions pas encore sauvegardées')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('account-sync-now'));
    expect(syncNow).toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('account-delete'));
    const confirm = screen.getByTestId('account-delete-confirm');
    await fireEvent.press(confirm);
    expect(deleteAccount).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('account-delete-input'), 'supprimer');
    await fireEvent.press(screen.getByTestId('account-delete-confirm'));
    await waitFor(() => expect(deleteAccount).toHaveBeenCalled());
  });
});
