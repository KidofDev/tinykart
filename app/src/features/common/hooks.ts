import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { getServices, type Services } from '@/services/registry';
import { useSettingsStore, type AppSettings, type SettingsPatch } from '@/stores/settings';

export function useServices(): Services {
  return getServices();
}

export function useSettings(): [AppSettings, (p: SettingsPatch) => Promise<void>] {
  const settings = useSettingsStore((s) => s.settings);
  const update = useCallback(
    (p: SettingsPatch) => useSettingsStore.getState().update(getServices().repos.settings, p),
    [],
  );
  return [settings, update];
}

export interface AsyncState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

/** Loads data when the screen gains focus (and when `deps` change). */
export function useFocusData<T>(loader: () => Promise<T>, deps: readonly unknown[]): AsyncState<T> {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const seq = useRef(0);

  const run = useCallback(() => {
    const n = ++seq.current;
    setLoading(true);
    loaderRef
      .current()
      .then((d) => {
        if (n === seq.current) {
          setData(d);
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (n === seq.current) setError(e);
      })
      .finally(() => {
        if (n === seq.current) setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useFocusEffect(run);
  return { data, error, loading, reload: run };
}

/** Same as useFocusData but without navigation (components outside screens). */
export function useData<T>(loader: () => Promise<T>, deps: readonly unknown[]): AsyncState<T> {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    loader()
      .then((d) => alive && setData(d))
      .catch((e: unknown) => alive && setError(e))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick((x) => x + 1) };
}
