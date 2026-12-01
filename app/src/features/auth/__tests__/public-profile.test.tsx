/** Pseudonym + public profile switch, and the list of sync failures (retry / dismiss). */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider, ToastProvider } from '@/design';
import i18n from '@/i18n';
import { CloudError, setCloudApi, type CloudApi } from '@/services/cloud';
import type { SyncService } from '@/services/contracts';
import { createDisabledSyncService, setSyncService } from '@/services/sync';

import { PublicProfile } from '../PublicProfile';
import { SyncFailures } from '../SyncFailures';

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

beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterEach(() => {
  setCloudApi(undefined);
  setSyncService(null);
});

function fakeCloud(
  profile: { username: string | null; isPublic: boolean },
  setUsername = jest.fn(),
) {
  const setPublic = jest.fn(async (on: boolean) => on);
  const api = {
    profile: {
      getMine: jest.fn(async () => ({ ...profile, avatarPath: null })),
      setUsername,
      setPublic,
    },
  } as unknown as CloudApi;
  setCloudApi(api);
  return { setUsername, setPublic };
}

describe('PublicProfile', () => {
  it('renders nothing without a backend', async () => {
    setCloudApi(null);
    await wrap(<PublicProfile />);
    expect(screen.queryByTestId('account-username')).toBeNull();
  });

  it('without a pseudonym the switch is locked; saving a pseudonym updates the row', async () => {
    const { setUsername } = fakeCloud(
      { username: null, isPublic: false },
      jest.fn(async (n: string) => n),
    );
    await wrap(<PublicProfile />);
    await waitFor(() => expect(screen.getByTestId('account-username')).toBeTruthy());
    expect(screen.getByTestId('account-public-toggle').props.accessibilityState?.disabled).toBe(
      true,
    );

    await fireEvent.press(screen.getByTestId('account-username'));
    await fireEvent.changeText(screen.getByTestId('account-username-input'), 'ab');
    await fireEvent.press(screen.getByTestId('account-username-save'));
    expect(setUsername).not.toHaveBeenCalled(); // 2 characters: refused before any request
    expect(screen.getByText(i18n.t('cloud:errors.invalid_username'))).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('account-username-input'), 'Lea_K');
    await act(async () => {
      await fireEvent.press(screen.getByTestId('account-username-save'));
    });
    expect(setUsername).toHaveBeenCalledWith('Lea_K');
    await waitFor(() => expect(screen.getByText('Lea_K')).toBeTruthy());
  });

  it('shows the server refusal in plain words', async () => {
    fakeCloud(
      { username: null, isPublic: false },
      jest.fn(async () => {
        throw new CloudError('username_taken');
      }),
    );
    await wrap(<PublicProfile />);
    await waitFor(() => expect(screen.getByTestId('account-username')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('account-username'));
    await fireEvent.changeText(screen.getByTestId('account-username-input'), 'Lea_K');
    await act(async () => {
      await fireEvent.press(screen.getByTestId('account-username-save'));
    });
    expect(screen.getByText(i18n.t('cloud:errors.username_taken'))).toBeTruthy();
  });

  it('the switch calls set_profile_visibility', async () => {
    const { setPublic } = fakeCloud({ username: 'Lea_K', isPublic: false });
    await wrap(<PublicProfile />);
    await waitFor(() => expect(screen.getByText('Lea_K')).toBeTruthy());
    await act(async () => {
      await fireEvent.press(screen.getByTestId('account-public-toggle'));
    });
    expect(setPublic).toHaveBeenCalledWith(true);
  });
});

describe('SyncFailures', () => {
  it('is empty without failures, lists the refused items and offers retry / dismiss', async () => {
    const retryFailed = jest.fn(async () => {});
    const dismissFailed = jest.fn(async () => {});
    setSyncService({
      ...createDisabledSyncService(),
      retryFailed,
      dismissFailed,
    } as unknown as SyncService);
    const { rerender } = await wrap(<SyncFailures failures={[]} />);
    expect(screen.queryByTestId('account-sync-failures')).toBeNull();

    await rerender(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider forceScheme="dark">
          <ToastProvider>
            <SyncFailures
              failures={[
                { entity: 'kart', id: 'k1', error: 'invalid' },
                { entity: 'session', id: 's1', error: 'trace' },
              ]}
            />
          </ToastProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(screen.getByText('2 items could not be synced')).toBeTruthy();
    expect(screen.getByText(/Kart · invalid data/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('account-sync-retry'));
    await fireEvent.press(screen.getByTestId('account-sync-dismiss'));
    expect(retryFailed).toHaveBeenCalled();
    expect(dismissFailed).toHaveBeenCalled();
  });
});
