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
  /** true between `refresh()` (pull to refresh) and the end of that reload */
  refreshing: boolean;
  /** reload and flag `refreshing` until the data is back */
  refresh: () => void;
}

interface LoadState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
}

function useLoader<T>(loader: () => Promise<T>) {
  const ref = useRef(loader);
  useEffect(() => {
    ref.current = loader;
  });
  return ref;
}

/** Loads data each time the screen gains focus, when `key` changes and on `reload()`. */
export function useFocusData<T>(loader: () => Promise<T>, key = ''): AsyncState<T> {
  const [state, setState] = useState<LoadState<T>>({ data: undefined, error: null, loading: true });
  const [tick, setTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const ref = useLoader(loader);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      ref
        .current()
        .then((data) => alive && setState({ data, error: null, loading: false }))
        .catch((error: unknown) => alive && setState((s) => ({ ...s, error, loading: false })))
        .finally(() => alive && setRefreshing(false));
      return () => {
        alive = false;
      };
      // key / tick are re-run triggers, not values read by the callback
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ref, key, tick]),
  );
  const reload = useCallback(() => setTick((x) => x + 1), []);
  const refresh = useCallback(() => {
    setRefreshing(true);
    setTick((x) => x + 1);
  }, []);
  return { ...state, reload, refreshing, refresh };
}

/** Same as useFocusData for components outside the navigator. */
export function useData<T>(loader: () => Promise<T>, key = ''): AsyncState<T> {
  const [state, setState] = useState<LoadState<T>>({ data: undefined, error: null, loading: true });
  const [tick, setTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const ref = useLoader(loader);
  useEffect(() => {
    let alive = true;
    ref
      .current()
      .then((data) => alive && setState({ data, error: null, loading: false }))
      .catch((error: unknown) => alive && setState((s) => ({ ...s, error, loading: false })))
      .finally(() => alive && setRefreshing(false));
    return () => {
      alive = false;
    };
  }, [ref, key, tick]);
  const reload = useCallback(() => setTick((x) => x + 1), []);
  const refresh = useCallback(() => {
    setRefreshing(true);
    setTick((x) => x + 1);
  }, []);
  return { ...state, reload, refreshing, refresh };
}
