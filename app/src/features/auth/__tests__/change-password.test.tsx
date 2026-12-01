/** "Change password" from the account: e-mailed code first (reauthenticate), then code + new password. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider, ToastProvider } from '@/design';
import i18n from '@/i18n';
import { createOfflineAuthService, setAuthService } from '@/services/auth';
import { AuthError, type AuthService, type AuthState } from '@/services/contracts';

import { ResetPasswordScreen } from '../AccountScreens';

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
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: () => mockBack(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useFocusEffect: jest.fn(),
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

const signedIn: AuthState = {
  status: 'signedIn',
  user: {
    id: 'u1',
    email: 'lea@exemple.fr',
    emailVerified: true,
    providers: ['email'],
    createdAt: 0,
  },
};

function install(over: Partial<AuthService> = {}) {
  const reauthenticate = jest.fn(async () => {});
  const updatePassword = jest.fn(async (_pw: string, _nonce?: string) => {});
  setAuthService({
    ...createOfflineAuthService(),
    configured: true,
    getState: () => signedIn,
    reauthenticate,
    updatePassword,
    ...over,
  });
  return { reauthenticate, updatePassword };
}

beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterEach(() => {
  setAuthService(null);
  mockBack.mockClear();
});

describe('change password with re-authentication', () => {
  it('asks for the code first, then saves with the code as nonce', async () => {
    const { reauthenticate, updatePassword } = install();
    await wrap(<ResetPasswordScreen />);
    expect(screen.getByTestId('reset-reauth')).toBeTruthy();
    expect(screen.queryByTestId('reset-password')).toBeNull();

    await fireEvent.press(screen.getByTestId('reset-send-code'));
    await waitFor(() => expect(screen.getByTestId('reset-form')).toBeTruthy());
    expect(reauthenticate).toHaveBeenCalledTimes(1);

    await fireEvent.changeText(screen.getByTestId('reset-password'), 'newpass123');
    await fireEvent.changeText(screen.getByTestId('reset-confirm'), 'newpass123');
    // no code yet: the button stays locked
    await fireEvent.press(screen.getByTestId('reset-submit'));
    expect(updatePassword).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('reset-code'), '12 34-56');
    await fireEvent.press(screen.getByTestId('reset-submit'));
    await waitFor(() => expect(updatePassword).toHaveBeenCalledWith('newpass123', '123456'));
    expect(mockBack).toHaveBeenCalled();
  });

  it('shows a clear message for a wrong code and lets the user ask for a new one', async () => {
    const { reauthenticate } = install({
      updatePassword: jest.fn(async () => {
        throw new AuthError('invalidCode');
      }),
    });
    await wrap(<ResetPasswordScreen />);
    await fireEvent.press(screen.getByTestId('reset-send-code'));
    await waitFor(() => expect(screen.getByTestId('reset-form')).toBeTruthy());
    await fireEvent.changeText(screen.getByTestId('reset-password'), 'newpass123');
    await fireEvent.changeText(screen.getByTestId('reset-confirm'), 'newpass123');
    await fireEvent.changeText(screen.getByTestId('reset-code'), '000000');
    await fireEvent.press(screen.getByTestId('reset-submit'));
    await waitFor(() => expect(screen.getByText(i18n.t('auth:errors.invalidCode'))).toBeTruthy());
    expect(mockBack).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('reset-resend-code'));
    await waitFor(() => expect(reauthenticate).toHaveBeenCalledTimes(2));
  });

  it('a failed code request (rate limit) is explained and stays on the first step', async () => {
    install({
      reauthenticate: jest.fn(async () => {
        throw new AuthError('rateLimited');
      }),
    });
    await wrap(<ResetPasswordScreen />);
    await fireEvent.press(screen.getByTestId('reset-send-code'));
    await waitFor(() => expect(screen.getByText(i18n.t('auth:errors.rateLimited'))).toBeTruthy());
    expect(screen.getByTestId('reset-reauth')).toBeTruthy();
  });
});
