/**
 * UUID v7 (RFC 9562): 48 bits of Unix time in ms, version 7, variant 10, 74 random bits. Ids sort
 * by creation time (good for B-tree keys on the server). Existing v4 ids stay valid: the server
 * only requires a lower-case textual UUID of any version (DATA_MODEL §1.3).
 */
const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));

export type RandomBytes = (n: number) => Uint8Array;

export function uuidv7(random: RandomBytes, nowMs: number = Date.now()): string {
  const b = new Uint8Array(16);
  b.set(random(16).subarray(0, 16));
  // 48-bit big-endian timestamp (no bitwise ops: ms epoch exceeds 32 bits)
  let t = Math.max(0, Math.floor(nowMs));
  for (let i = 5; i >= 0; i--) {
    b[i] = t % 256;
    t = Math.floor(t / 256);
  }
  b[6] = (b[6]! & 0x0f) | 0x70;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => HEX[x]!);
  return `${h.slice(0, 4).join('')}-${h.slice(4, 6).join('')}-${h.slice(6, 8).join('')}-${h
    .slice(8, 10)
    .join('')}-${h.slice(10).join('')}`;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
