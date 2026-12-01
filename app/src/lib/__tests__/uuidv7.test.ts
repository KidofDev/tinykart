import { UUID_RE, uuidv7 } from '../uuidv7';

const fixed = (n: number) => new Uint8Array(n).fill(0xff);

describe('uuidv7', () => {
  it('has version 7, RFC variant and the timestamp in the first 48 bits', () => {
    const id = uuidv7(fixed, 0x018f_1234_5678);
    expect(id).toMatch(UUID_RE);
    expect(id.startsWith('018f1234-5678-7')).toBe(true);
    expect(id[19]).toMatch(/[89ab]/);
  });
  it('sorts by creation time', () => {
    const a = uuidv7(fixed, 1_700_000_000_000);
    const b = uuidv7(fixed, 1_700_000_000_001);
    expect(a < b).toBe(true);
  });
  it('is random below the timestamp', () => {
    const r = (n: number) => Uint8Array.from({ length: n }, () => Math.floor(Math.random() * 256));
    expect(uuidv7(r, 1)).not.toBe(uuidv7(r, 1));
  });
});
