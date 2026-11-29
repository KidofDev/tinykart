/** Default KeyValueStore: expo-sqlite's kv-store (survives app restarts, no extra dependency). */
import Storage from 'expo-sqlite/kv-store';

import type { KeyValueStore } from './adapter';

export const sqliteKvStore: KeyValueStore = {
  get: (k) => Storage.getItemAsync(k),
  set: (k, v) => Storage.setItemAsync(k, v),
  remove: async (k) => {
    await Storage.removeItemAsync(k);
  },
};
