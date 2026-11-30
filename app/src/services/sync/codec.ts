/**
 * Raw GPS fixes / IMU samples travel as gzip + base64 JSON (`fixes_gz`, `imu_gz`).
 * fflate is pure JS (works in Hermes and Jest); base64 is home-made so it does not depend on
 * `btoa` / `Buffer` being present.
 */
import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < ALPHABET.length; i++) t[ALPHABET.charCodeAt(i)] = i;
  return t;
})();

export function bytesToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  let chunk = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const n = (a << 16) | (b << 8) | c;
    chunk +=
      ALPHABET[(n >> 18) & 63]! +
      ALPHABET[(n >> 12) & 63]! +
      (i + 1 < bytes.length ? ALPHABET[(n >> 6) & 63]! : '=') +
      (i + 2 < bytes.length ? ALPHABET[n & 63]! : '=');
    if (chunk.length >= 4096) {
      parts.push(chunk);
      chunk = '';
    }
  }
  parts.push(chunk);
  return parts.join('');
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const v = [0, 1, 2, 3].map((k) =>
      i + k < clean.length ? LOOKUP[clean.charCodeAt(i + k)]! : -1,
    );
    if (v[0]! < 0 || v[1]! < 0) throw new Error('invalid base64');
    const n = (v[0]! << 18) | (v[1]! << 12) | (Math.max(0, v[2]!) << 6) | Math.max(0, v[3]!);
    out[o++] = (n >> 16) & 255;
    if (v[2]! >= 0) out[o++] = (n >> 8) & 255;
    if (v[3]! >= 0) out[o++] = n & 255;
  }
  return out.subarray(0, o);
}

/** JSON → gzip → base64. */
export function packJson(value: unknown): string {
  return bytesToBase64(gzipSync(strToU8(JSON.stringify(value)), { level: 6 }));
}

/** base64 → gunzip → JSON. Throws on corrupt input. */
export function unpackJson<T>(packed: string): T {
  return JSON.parse(strFromU8(gunzipSync(base64ToBytes(packed)))) as T;
}
