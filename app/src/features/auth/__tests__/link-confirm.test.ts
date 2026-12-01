/** Auth deep links: another account open → ask first (SECURITY.md A1). */
import { Alert } from 'react-native';

import i18n from '@/i18n';
import { createOfflineAuthService, setAuthService } from '@/services/auth';
import type { AuthService } from '@/services/contracts';

import { handleAuthLink } from '../useAccountBoot';
import { useLinkStatus } from '../linkStatus';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

const SIGNED_IN = {
  status: 'signedIn' as const,
  user: {
    id: 'u',
    email: 'lea@exemple.fr',
    emailVerified: true,
    providers: ['email' as const],
    createdAt: 0,
  },
};

function install(result: 'confirm' | 'signedIn') {
  const confirmPendingLink = jest.fn(async () => 'signedIn' as const);
  const dismissPendingLink = jest.fn();
  setAuthService({
    ...createOfflineAuthService(),
    configured: true,
    getState: () => SIGNED_IN,
    handleDeepLink: jest.fn(async () => result),
    confirmPendingLink,
    dismissPendingLink,
  } as unknown as AuthService);
  return { confirmPendingLink, dismissPendingLink };
}

beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterEach(() => {
  setAuthService(null);
  jest.restoreAllMocks();
});

describe('handleAuthLink', () => {
  it('asks the user, naming the open account, and only continues on "Continue"', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { confirmPendingLink, dismissPendingLink } = install('confirm');
    await handleAuthLink('chronokart://account/callback?code=abc');
    expect(alert).toHaveBeenCalledTimes(1);
    const [title, message, buttons] = alert.mock.calls[0]!;
    expect(title).toBe(i18n.t('auth:link.confirmTitle'));
    expect(message).toContain('lea@exemple.fr');
    expect(confirmPendingLink).not.toHaveBeenCalled(); // nothing happened yet

    buttons![0]!.onPress!(); // Cancel
    expect(dismissPendingLink).toHaveBeenCalled();
    expect(confirmPendingLink).not.toHaveBeenCalled();

    buttons![1]!.onPress!(); // Continue
    await Promise.resolve();
    expect(confirmPendingLink).toHaveBeenCalledTimes(1);
  });

  it('does not ask when the link was requested by this phone', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    install('signedIn');
    await handleAuthLink('chronokart://account/callback?code=abc');
    expect(alert).not.toHaveBeenCalled();
    expect(useLinkStatus.getState().state).toBe('signedIn');
  });

  it('ignores anything that is not an account link', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    install('confirm');
    await handleAuthLink('chronokart://simulator');
    await handleAuthLink(null);
    expect(alert).not.toHaveBeenCalled();
  });
});
