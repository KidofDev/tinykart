/**
 * Supabase session storage over expo-secure-store (Keychain / Android Keystore).
 *
 * SecureStore warns above ~2048 bytes per value and some Android devices fail outright, while a
 * Supabase session (access + refresh token + user JSON) is 3–6 KB. The adapter therefore splits
 * each value into chunks of at most CHUNK_BYTES UTF-8 bytes:
 *
 *   `<key>.n`      number of chunks (written LAST, so a crash mid-write leaves the old value)
 *   `<key>.0..n-1` the chunks
 *
 * Reading returns null when any chunk is missing (the session is then simply absent: the user
 * signs in again, nothing breaks). Removing deletes the count first, then every chunk.
 * SecureStore keys only allow `[A-Za-z0-9._-]`: other characters are replaced by `_`.
 */
export interface KeyValueStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

/** What supabase-js expects as `auth.storage` (SupportedStorage). */
export interface AsyncStorageLike {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export const CHUNK_BYTES = 1800;

const safeKey = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');

function utf8Length(cp: number): number {
  if (cp < 0x80) return 1;
  if (cp < 0x800) return 2;
  if (cp < 0x10000) return 3;
  return 4;
}

/** Splits on code points (never inside a surrogate pair), each piece ≤ maxBytes in UTF-8. */
export function splitUtf8(value: string, maxBytes = CHUNK_BYTES): string[] {
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of value) {
    const b = utf8Length(ch.codePointAt(0)!);
    if (bytes + b > maxBytes && cur) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  if (cur || out.length === 0) out.push(cur);
  return out;
}

export function createChunkedStorage(
  store: KeyValueStore,
  maxBytes = CHUNK_BYTES,
): AsyncStorageLike {
  const countKey = (k: string) => `${safeKey(k)}.n`;
  const partKey = (k: string, i: number) => `${safeKey(k)}.${i}`;

  async function readCount(key: string): Promise<number> {
    const raw = await store.getItemAsync(countKey(key));
    const n = raw == null ? 0 : Number.parseInt(raw, 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  return {
    async getItem(key) {
      const n = await readCount(key);
      if (n === 0) return null;
      const parts: string[] = [];
      for (let i = 0; i < n; i++) {
        const p = await store.getItemAsync(partKey(key, i));
        if (p == null) return null;
        parts.push(p);
      }
      return parts.join('');
    },
    async setItem(key, value) {
      const old = await readCount(key);
      const parts = splitUtf8(value, maxBytes);
      for (let i = 0; i < parts.length; i++) await store.setItemAsync(partKey(key, i), parts[i]!);
      await store.setItemAsync(countKey(key), String(parts.length));
      for (let i = parts.length; i < old; i++) await store.deleteItemAsync(partKey(key, i));
    },
    async removeItem(key) {
      const n = await readCount(key);
      await store.deleteItemAsync(countKey(key));
      for (let i = 0; i < n; i++) await store.deleteItemAsync(partKey(key, i));
    },
  };
}
