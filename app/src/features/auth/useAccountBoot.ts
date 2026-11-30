/**
 * Mounted once in the root layout: starts the background sync, tells it when a Live session runs,
 * and hands auth deep links (`chronokart://account/...`) to the AuthService. Does nothing at all
 * when the backend is not configured (no listener, no network).
 */
import { useEffect } from 'react';
import { Linking } from 'react-native';

import { getAuthService, toAuthError } from '@/services/auth';
import { getSyncService, setLiveActiveProbe } from '@/services/sync';
import { useLiveStore } from '@/stores/live';

import { setLinkStatus } from './linkStatus';

const LIVE_PHASES = new Set(['locating', 'learning', 'timing', 'finishing']);

export function isLiveRunning(): boolean {
  const phase = useLiveStore.getState().snapshot?.phase;
  return phase != null && LIVE_PHASES.has(phase);
}

export async function handleAuthLink(url: string | null | undefined): Promise<void> {
  if (!url || !/^chronokart:\/\/\/?account\//i.test(url)) return;
  const auth = getAuthService();
  setLinkStatus({ state: 'working' });
  try {
    const r = await auth.handleDeepLink(url);
    if (r === 'ignored') setLinkStatus({ state: 'idle' });
    else setLinkStatus({ state: r });
  } catch (e) {
    setLinkStatus({ state: 'error', error: toAuthError(e).code });
  }
}

export function useAccountBoot(): void {
  useEffect(() => {
    if (!getAuthService().configured) return;
    setLiveActiveProbe(isLiveRunning);
    const sync = getSyncService();
    sync.start();
    void Linking.getInitialURL()
      .then(handleAuthLink)
      .catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => void handleAuthLink(url));
    return () => {
      sub.remove();
      sync.stop();
    };
  }, []);
}
