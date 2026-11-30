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
  /** bumped by every stop() (and unmount): a start() awaiting ensureReady() is cancelled */
  const genRef = useRef(0);

  const stop = useCallback(() => {
    genRef.current++;
    stopRef.current?.();
    stopRef.current = null;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    setScanning(false);
  }, []);

  const start = useCallback(
    async (timeoutMs = 15000) => {
      stop();
      const gen = genRef.current;
      setError(null);
      setDevices([]);
      const ready = await client.ensureReady();
      if (gen !== genRef.current) return; // stopped or unmounted meanwhile
      if (!ready) {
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
 * layout). No-op when nothing is paired. Never shows a system permission prompt: if the
 * Bluetooth permission was revoked it does nothing (the KartBox screen asks again).
 */
export function useKartBoxAutoConnect(client: KartBoxClientImpl = getKartBoxClient()): void {
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const id = await client.getPairedId();
      if (!id || cancelled) return;
      if (cancelled) return;
      if (await client.ensureReady({ request: false })) {
        if (!cancelled) await client.autoConnect();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client]);
}
