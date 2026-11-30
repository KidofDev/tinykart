import { Platform } from 'react-native';
import * as Location from 'expo-location';

import { setBackgroundLocationListener } from './backgroundTask';
import { createExpoLocationApi } from './expoLocationApi';

jest.mock('./backgroundTask', () => ({
  BACKGROUND_LOCATION_TASK: 'task',
  setBackgroundLocationListener: jest.fn(),
}));

jest.mock('expo-location', () => ({
  Accuracy: { Lowest: 1, BestForNavigation: 6 },
  ActivityType: { AutomotiveNavigation: 2 },
  isBackgroundLocationAvailableAsync: jest.fn(async () => true),
  getBackgroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
  startLocationUpdatesAsync: jest.fn(async () => undefined),
  stopLocationUpdatesAsync: jest.fn(async () => undefined),
  hasStartedLocationUpdatesAsync: jest.fn(async () => true),
}));

const loc = jest.mocked(Location);
const setListener = jest.mocked(setBackgroundLocationListener);
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

const api = () =>
  createExpoLocationApi({ notification: () => ({ title: 'Session', body: 'GPS' }) });

beforeEach(() => {
  jest.clearAllMocks();
  loc.getBackgroundPermissionsAsync.mockResolvedValue({ granted: true } as never);
});

describe('expoLocationApi background', () => {
  it('removes the task listener when startLocationUpdatesAsync throws', async () => {
    loc.startLocationUpdatesAsync.mockRejectedValueOnce(new Error('not allowed'));
    await expect(api().startBackground(() => undefined)).rejects.toThrow('not allowed');
    expect(setListener).toHaveBeenLastCalledWith(null);
  });

  it('starts the full-accuracy task with a foreground service killed with the app', async () => {
    const release = await api().startBackground(() => undefined);
    const opts = loc.startLocationUpdatesAsync.mock.calls[0]?.[1];
    expect(opts).toMatchObject({
      accuracy: 6,
      distanceInterval: 0,
      foregroundService: { notificationTitle: 'Session', killServiceOnDestroy: true },
    });
    release();
    await settle();
    expect(loc.stopLocationUpdatesAsync).toHaveBeenCalledWith('task');
  });

  describe('keepAlive', () => {
    const os = Platform.OS;
    afterEach(() => {
      Platform.OS = os;
    });

    it('Android: low-power task carrying the foreground service', async () => {
      Platform.OS = 'android';
      const release = await api().keepAlive!();
      expect(release).not.toBeNull();
      expect(loc.startLocationUpdatesAsync.mock.calls[0]?.[1]).toMatchObject({
        accuracy: 1,
        timeInterval: 60000,
        foregroundService: { killServiceOnDestroy: true },
      });
      release!();
      await settle();
      expect(loc.stopLocationUpdatesAsync).toHaveBeenCalled();
    });

    it('Android without background permission: null, nothing started', async () => {
      Platform.OS = 'android';
      loc.getBackgroundPermissionsAsync.mockResolvedValue({ granted: false } as never);
      expect(await api().keepAlive!()).toBeNull();
      expect(loc.startLocationUpdatesAsync).not.toHaveBeenCalled();
    });

    it('iOS: relies on bluetooth-central, starts nothing', async () => {
      Platform.OS = 'ios';
      const release = await api().keepAlive!();
      expect(release).not.toBeNull();
      expect(loc.startLocationUpdatesAsync).not.toHaveBeenCalled();
    });
  });
});
