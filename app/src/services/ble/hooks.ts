/**
 * React hooks over the KartBox client, for the pairing / status UI (agent `app`).
 * Texts: map `error` to `t('kartbox:errors.' + error)` and `state` to
 * `t('kartbox:state.' + state)`.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import type { DiscoveredBox } from '../contracts';
import { getKartBoxClient } from './index';
import { firmwareUpdateInfo, type FirmwareUpdateInfo } from './firmware';
import type { KartBoxClientImpl, KartBoxErrorCode, KartBoxSnapshot } from './KartBoxClient';

export interface UseKartBox extends KartBoxSnapshot {
  connected: boolean;
  firmware: FirmwareUpdateInfo;
  client: KartBoxClientImpl;
}

/** Connection state, battery, info frame, firmware status. Re-renders on every change. */
export function useKartBox(client: KartBoxClientImpl = getKartBoxClient()): UseKartBox {
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot);
  return {
    ...snap,
    connected: snap.state === 'connected',
    firmware: firmwareUpdateInfo(snap.info),
    client,
  };
}

export interface UseKartBoxScan {
  scanning: boolean;
  devices: DiscoveredBox[];
  error: KartBoxErrorCode | null;
  start(timeoutMs?: number): Promise<void>;
  stop(): void;
}

/**
 * Scan helper: checks permissions / Bluetooth, lists boxes (strongest signal first,
 * de-duplicated by id) and stops the scan on unmount.
 */
export function useKartBoxScan(client: KartBoxClientImpl = getKartBoxClient()): UseKartBoxScan {
  const [devices, setDevices] = useState<DiscoveredBox[]>([]);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<KartBoxErrorCode | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    setScanning(false);
  }, []);

  const start = useCallback(
    async (timeoutMs = 15000) => {
      stop();
      setError(null);
      setDevices([]);
      if (!(await client.ensureReady())) {
        setError(client.getSnapshot().error ?? 'bluetoothOff');
        return;
      }
      setScanning(true);
      stopRef.current = client.scan((d) => {
        setDevices((prev) => {
          const rest = prev.filter((p) => p.id !== d.id);
          return [...rest, d].sort((a, b) => (b.rssi ?? -999) - (a.rssi ?? -999));
        });
      }, timeoutMs);
      timerRef.current = setTimeout(() => {
        stopRef.current = null;
        setScanning(false);
        const e = client.getSnapshot().error;
        if (e === 'scanFailed') setError(e);
      }, timeoutMs);
    },
    [client, stop],
  );

  useEffect(() => stop, [stop]);

  return { scanning, devices, error, start, stop };
}

/**
 * Reconnects to the remembered box once when the component mounts (use in the root
 * layout). No-op when nothing is paired.
 */
export function useKartBoxAutoConnect(client: KartBoxClientImpl = getKartBoxClient()): void {
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const id = await client.getPairedId();
      if (!id || cancelled) return;
      if (await client.ensureReady()) await client.autoConnect();
    })();
    return () => {
      cancelled = true;
    };
  }, [client]);
}
