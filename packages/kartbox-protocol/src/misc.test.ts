import { createSeqTracker, fromBase64, toBase64 } from './index';

describe('base64', () => {
  const cases: [string, string][] = [
    ['', ''],
    ['f', 'Zg=='],
    ['fo', 'Zm8='],
    ['foo', 'Zm9v'],
    ['foob', 'Zm9vYg=='],
    ['fooba', 'Zm9vYmE='],
    ['foobar', 'Zm9vYmFy'],
  ];
  const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

  it.each(cases)('RFC 4648 vector %j', (plain, b64) => {
    expect(toBase64(ascii(plain))).toBe(b64);
    expect(fromBase64(b64)).toEqual(ascii(plain));
  });

  it('round-trips every byte value', () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(fromBase64(toBase64(all))).toEqual(all);
    expect(toBase64(Uint8Array.from([0xfb, 0xff]))).toBe('+/8=');
  });

  it('accepts missing padding, whitespace and URL-safe characters', () => {
    expect(fromBase64('Zm9vYg')).toEqual(ascii('foob'));
    expect(fromBase64(' Zm9v\nYmFy\r\t')).toEqual(ascii('foobar'));
    expect(fromBase64('-_8')).toEqual(Uint8Array.from([0xfb, 0xff]));
  });

  it('rejects invalid input', () => {
    expect(() => fromBase64('Zm9v*')).toThrow('invalid base64 character');
    expect(() => fromBase64('Zm9vé')).toThrow('invalid base64 character');
    expect(() => fromBase64('Z')).toThrow('invalid base64 length');
  });
});

describe('createSeqTracker', () => {
  it('counts nothing on a clean stream, including the 255 → 0 wrap', () => {
    const t = createSeqTracker();
    for (let i = 250; i < 260; i++) expect(t.push(i & 0xff)).toBe(0);
    expect(t.lost()).toBe(0);
  });

  it('counts gaps across the wrap', () => {
    const t = createSeqTracker();
    t.push(10);
    expect(t.push(13)).toBe(2);
    t.push(254);
    expect(t.lost()).toBe(2 + 240);
    expect(t.push(1)).toBe(2); // 255 and 0 lost
    expect(t.lost()).toBe(244);
  });

  it('ignores duplicates and resets', () => {
    const t = createSeqTracker();
    t.push(5);
    expect(t.push(5)).toBe(0);
    expect(t.push(7)).toBe(1);
    t.reset();
    expect(t.lost()).toBe(0);
    expect(t.push(100)).toBe(0);
    expect(t.push(101)).toBe(0);
  });
});
