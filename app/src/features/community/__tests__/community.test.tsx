/** Friends, leaderboards, stand screens and the command banner (fake cloud API, fake sharing). */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider, ToastProvider } from '@/design';
import i18n from '@/i18n';
import { setAuthService, createOfflineAuthService } from '@/services/auth';
import { CloudError, setCloudApi, type CloudApi } from '@/services/cloud';
import type { AuthService } from '@/services/contracts';
import { createSharing, setSharing, type Sharing, type StandChannel } from '@/services/stand';

import { StandCommandBanner } from '@/features/stand/StandCommandBanner';
import { StandScreen } from '@/features/stand/StandScreen';
import { FriendsScreen } from '../FriendsScreen';
import { LeaderboardScreen } from '../LeaderboardScreen';
import { cleanRentalNumber } from '../RentalKartFields';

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
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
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

const SIGNED_IN = {
  status: 'signedIn' as const,
  user: {
    id: 'u',
    email: 'a@b.fr',
    emailVerified: true,
    providers: ['email' as const],
    createdAt: 0,
  },
};
const signedIn = () =>
  setAuthService({
    ...createOfflineAuthService(),
    configured: true,
    getState: () => SIGNED_IN, // same object every time (useSyncExternalStore)
  } as AuthService);

beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterEach(() => {
  setCloudApi(undefined);
  setAuthService(null);
  setSharing(null);
});

describe('FriendsScreen', () => {
  it('lists requests and friends, accepts a request and sends one', async () => {
    const friends = {
      list: jest
        .fn()
        .mockResolvedValueOnce([
          {
            userId: 'x',
            username: 'bob',
            avatarPath: null,
            status: 'pending',
            direction: 'incoming',
            since: '',
          },
          {
            userId: 'y',
            username: 'zoe',
            avatarPath: null,
            status: 'accepted',
            direction: 'mutual',
            since: '',
          },
        ])
        .mockResolvedValue([]),
      respond: jest.fn(async () => {}),
      request: jest.fn(async () => 'pending' as const),
    };
    setCloudApi({ friends } as unknown as CloudApi);
    await wrap(<FriendsScreen />);
    await waitFor(() => expect(screen.getByTestId('friend-accept-bob')).toBeTruthy());
    expect(screen.getByTestId('friend-zoe')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('friend-accept-bob'));
    expect(friends.respond).toHaveBeenCalledWith('x', true);

    await fireEvent.changeText(screen.getByTestId('friends-name'), 'lea_k');
    await fireEvent.press(screen.getByTestId('friends-add'));
    await waitFor(() => expect(friends.request).toHaveBeenCalledWith('lea_k'));
  });

  it('a refusal is told in plain words', async () => {
    const friends = {
      list: jest.fn(async () => []),
      request: jest.fn(async () => {
        throw new CloudError('not_found');
      }),
    };
    setCloudApi({ friends } as unknown as CloudApi);
    await wrap(<FriendsScreen />);
    await fireEvent.changeText(screen.getByTestId('friends-name'), 'ghost');
    await fireEvent.press(screen.getByTestId('friends-add'));
    await waitFor(() => expect(screen.getByText(i18n.t('cloud:errors.not_found'))).toBeTruthy());
  });
});

describe('LeaderboardScreen', () => {
  it('shows the ranking and the rental karts; the scope switch reloads', async () => {
    const leaderboard = {
      get: jest.fn(async () => [
        {
          rank: 1,
          username: 'ana',
          timeMs: 60_500,
          kartType: 'rental',
          drivenAt: 'd',
          isMe: false,
          isFriend: false,
        },
        {
          rank: 5,
          username: 'lea',
          timeMs: 62_000,
          kartType: null,
          drivenAt: 'd',
          isMe: true,
          isFriend: false,
        },
      ]),
      rentalKarts: jest.fn(async () => [
        { rentalNumber: '12', drivers: 5, laps: 30, bestTimeMs: 60_000, medianBestMs: 61_000 },
      ]),
    };
    setCloudApi({ leaderboard } as unknown as CloudApi);
    await wrap(<LeaderboardScreen trackId="T" />);
    await waitFor(() => expect(screen.getByTestId('leaderboard-row-1')).toBeTruthy());
    expect(screen.getByText(/5\. lea \(You\)/)).toBeTruthy();
    expect(screen.getByTestId('rental-row-12')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('leaderboard-scope-friends'));
    await waitFor(() =>
      expect(leaderboard.get).toHaveBeenLastCalledWith({
        trackId: 'T',
        scope: 'friends',
        period: 'all',
      }),
    );
  });

  it('explains when no kart has enough drivers yet', async () => {
    setCloudApi({
      leaderboard: { get: jest.fn(async () => []), rentalKarts: jest.fn(async () => []) },
    } as unknown as CloudApi);
    await wrap(<LeaderboardScreen trackId="T" />);
    await waitFor(() => expect(screen.getByTestId('rental-empty')).toBeTruthy());
  });
});

function fakeChannel() {
  const msg = new Set<(e: string, p: unknown) => void>();
  const ch = {
    getStatus: () => 'connected' as const,
    open: () => {},
    close: () => {},
    send: () => {},
    onMessage: (cb: (e: string, p: unknown) => void) => {
      msg.add(cb);
      return () => msg.delete(cb);
    },
    onStatus: () => () => {},
    track: () => {},
    others: () => 1,
    roles: () => [],
    onPresence: () => () => {},
    deliver: (e: string, p: unknown) => msg.forEach((l) => l(e, p)),
  };
  return ch as unknown as StandChannel & typeof ch;
}

function installSharing() {
  const ch = fakeChannel();
  const stand = {
    create: jest.fn(async () => ({ id: 'L1', code: 'K7MQ2X', topic: 'stand:L1', expiresAt: 'e' })),
    end: jest.fn(async () => {}),
  };
  setCloudApi({ stand } as unknown as CloudApi);
  const sharing: Sharing = createSharing({
    cloud: () => ({ stand }) as unknown as CloudApi,
    makeChannel: () => ch,
    live: () => ({
      getSnapshot: () => ({ phase: 'idle', laps: [] }) as never,
      getAnchor: () => ({ running: false, lapMs: 0, at: 0, rate: 1 }),
      onEvent: () => () => {},
    }),
  });
  setSharing(sharing);
  return { sharing, ch, stand };
}

describe('StandScreen', () => {
  it('starts the sharing, shows the code, stops it', async () => {
    signedIn();
    const { stand } = installSharing();
    await wrap(<StandScreen />);
    await fireEvent.press(screen.getByTestId('stand-start'));
    await waitFor(() => expect(screen.getByTestId('stand-code')).toBeTruthy());
    expect(screen.getByText('K7MQ2X')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('stand-stop'));
    await waitFor(() => expect(stand.end).toHaveBeenCalledWith('L1'));
  });

  it('the join button needs a valid 6-character code', async () => {
    signedIn();
    installSharing();
    await wrap(<StandScreen />);
    await fireEvent.changeText(screen.getByTestId('stand-code-input'), 'k7m');
    expect(screen.getByTestId('stand-join').props.accessibilityState?.disabled).toBe(true);
    await fireEvent.changeText(screen.getByTestId('stand-code-input'), 'k7m-q2x');
    expect(screen.getByTestId('stand-join').props.accessibilityState?.disabled).toBeFalsy();
  });
});

describe('StandCommandBanner', () => {
  it('shows the stand command big, once, and nothing when there is none', async () => {
    const { sharing, ch } = installSharing();
    await wrap(<StandCommandBanner />);
    expect(screen.queryByTestId('stand-command-banner')).toBeNull();
    await act(async () => {
      await sharing.start();
    });
    await act(async () => {
      ch.deliver('msg', { id: 'a1', c: 'BOX' });
    });
    expect(screen.getByTestId('stand-command-text').props.children).toBe('Come in');
    await act(async () => {
      ch.deliver('msg', { id: 'a1', c: 'BOX' }); // repeated: not shown again
    });
    await fireEvent.press(screen.getByTestId('stand-command-banner'));
    expect(screen.queryByTestId('stand-command-banner')).toBeNull();
    await act(async () => {
      ch.deliver('msg', { id: 'a2', c: 'TXT', t: 'Gaz !' });
    });
    expect(screen.getByTestId('stand-command-text').props.children).toBe('Gaz !');
  });
});

describe('rental number', () => {
  it('keeps letters and digits, 8 characters at most', () => {
    expect(cleanRentalNumber('a-3 !')).toBe('a3');
    expect(cleanRentalNumber('123456789')).toBe('12345678');
  });
});
