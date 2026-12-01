import {
  acceptsEvent,
  backoffMs,
  byteSize,
  canSendCommand,
  CODE_RE,
  decode,
  Dedup,
  encode,
  isStale,
  lapMessage,
  MAX_MESSAGE_BYTES,
  MAX_SENDS,
  newCommandId,
  normalizeCode,
  Outbox,
  parseTopic,
  RESEND_AFTER_MS,
  SENDERS,
  shouldSendState,
  topicFor,
  EVENTS,
} from '../src';

const UUID = '0192f1c0-0000-7000-8000-000000000001';

describe('topic et code', () => {
  it('construit et relit stand:<uuid>', () => {
    expect(topicFor(UUID)).toBe(`stand:${UUID}`);
    expect(parseTopic(`stand:${UUID}`)).toBe(UUID);
    expect(parseTopic('stand:../x')).toBeNull();
    expect(parseTopic(`autre:${UUID}`)).toBeNull();
    expect(() => topicFor('nope')).toThrow();
  });
  it('code à 6 caractères sans I O 0 1', () => {
    expect(CODE_RE.test('AB2CD9')).toBe(true);
    for (const bad of ['AB2CD', 'AB2CDI', 'AB2CD0', 'ab2cd9', 'AB2CD99']) {
      expect(CODE_RE.test(bad)).toBe(false);
    }
    expect(normalizeCode(' ab2-cd9 ')).toBe('AB2CD9');
  });
});

describe('décodage strict', () => {
  const ok = (event: Parameters<typeof decode>[0], p: unknown) => decode(event, p).ok;

  it('state', () => {
    expect(ok('state', { n: 3, el: 41230, last: 62010, best: 61500, run: 1 })).toBe(true);
    expect(ok('state', { n: 0, el: 0, last: null, best: null, run: 0 })).toBe(true);
    for (const bad of [
      { n: 3, el: 1, last: null, best: null, run: 2 },
      { n: 3.5, el: 1, last: null, best: null, run: 1 },
      { n: 3, el: -1, last: null, best: null, run: 1 },
      { n: 3, el: 1, last: 0, best: null, run: 1 },
      { n: 3, el: 1, last: null, best: null, run: 1, x: 1 },
      { n: 3, el: 1, last: null, run: 1 },
    ]) {
      expect(ok('state', bad)).toBe(false);
    }
  });

  it('lap', () => {
    expect(ok('lap', { n: 2, ms: 61500, s: [20000, null, 21000], b: true, d: -510 })).toBe(true);
    expect(ok('lap', { n: 1, ms: 62000, s: [], b: false, d: null })).toBe(true);
    expect(ok('lap', { n: 1, ms: 62000, s: new Array(13).fill(1), b: false, d: null })).toBe(false);
    expect(ok('lap', { n: 1, ms: 62000, s: ['x'], b: false, d: null })).toBe(false);
    expect(ok('lap', { n: 1, ms: 62000, s: [], b: 1, d: null })).toBe(false);
    expect(ok('lap', { n: 1, ms: 62000, s: [], b: true, d: 9e9 })).toBe(false);
    expect(ok('lap', { n: 1001, ms: 62000, s: [], b: true, d: 0 })).toBe(false);
  });

  it('msg : commandes, texte seulement avec TXT, caractères de contrôle refusés', () => {
    expect(ok('msg', { id: 'a1b2c3d4', c: 'BOX' })).toBe(true);
    expect(ok('msg', { id: 'a1', c: 'TXT', t: 'Pousse à fond 🏁' })).toBe(true);
    expect(ok('msg', { id: 'a1', c: 'TXT' })).toBe(false);
    expect(ok('msg', { id: 'a1', c: 'BOX', t: 'x' })).toBe(false);
    expect(ok('msg', { id: 'a1', c: 'TXT', t: 'x'.repeat(21) })).toBe(false);
    expect(ok('msg', { id: 'a1', c: 'TXT', t: 'a\nb' })).toBe(false);
    expect(ok('msg', { id: 'a1', c: 'TXT', t: '' })).toBe(false);
    expect(ok('msg', { id: 'A1', c: 'BOX' })).toBe(false);
    expect(ok('msg', { id: 'a1', c: 'PIT' })).toBe(false);
    expect(ok('msg', { id: 'a1', c: 'PLUS2' })).toBe(true);
  });

  it('ack, hello, end', () => {
    expect(ok('ack', { id: 'abc' })).toBe(true);
    expect(ok('ack', { id: '../' })).toBe(false);
    expect(ok('hello', {})).toBe(true);
    expect(ok('hello', { a: 1 })).toBe(false);
    expect(ok('end', {})).toBe(true);
  });

  it('refuse les formes inattendues sans lever', () => {
    for (const p of [null, undefined, 'x', 3, [], [1]]) expect(ok('state', p)).toBe(false);
    expect(decode('inconnu' as never, {}).ok).toBe(false);
    expect(decode('constructor' as never, {}).ok).toBe(false);
  });

  it('refuse un message de plus de 200 octets', () => {
    const t = '🏁'.repeat(20); // 20 caractères mais 80 octets
    const m = { id: 'a1', c: 'TXT', t };
    expect(byteSize(m)).toBeLessThan(MAX_MESSAGE_BYTES);
    expect(decode('msg', m).ok).toBe(true);
    const lap = { n: 1, ms: 1, s: new Array(12).fill(3_600_000), b: false, d: -3_600_000 };
    expect(byteSize(lap)).toBeLessThan(MAX_MESSAGE_BYTES);
  });

  it('chaque événement a un émetteur', () => {
    expect(EVENTS.every((e) => SENDERS[e] === 'driver' || SENDERS[e] === 'stand')).toBe(true);
    expect(SENDERS.msg).toBe('stand');
    expect(SENDERS.lap).toBe('driver');
  });
});

describe('encodage', () => {
  it('produit une enveloppe broadcast ; lève sur un message invalide', () => {
    const e = encode('ack', { id: 'abc' });
    expect(e).toEqual({ type: 'broadcast', event: 'ack', payload: { id: 'abc' } });
    expect(() => encode('ack', { id: 'ABC!' })).toThrow('invalid ack');
  });
  it('lapMessage arrondit et plafonne les secteurs', () => {
    const m = lapMessage({ n: 4, timeMs: 61499.6, sectorMs: [20000.4, null, 21000] }, true, -509.7);
    expect(m).toEqual({ n: 4, ms: 61500, s: [20000, null, 21000], b: true, d: -510 });
    expect(decode('lap', m).ok).toBe(true);
    expect(
      lapMessage({ n: 1, timeMs: 5, sectorMs: new Array(20).fill(1) }, false, null).s,
    ).toHaveLength(12);
  });
  it('identifiants de consigne valides', () => {
    for (let i = 0; i < 50; i++) expect(decode('ack', { id: newCommandId() }).ok).toBe(true);
    expect(newCommandId(() => 0)).toBe('00000000');
    expect(newCommandId(() => 0.999)).toBe('zzzzzzzz');
  });
});

describe('fiabilité', () => {
  it('Dedup : une consigne répétée n est traitée qu une fois, mémoire bornée', () => {
    const d = new Dedup(3);
    expect(d.isNew('a')).toBe(true);
    expect(d.isNew('a')).toBe(false);
    d.isNew('b');
    d.isNew('c');
    d.isNew('d'); // chasse 'a'
    expect(d.isNew('a')).toBe(true);
  });

  it('Outbox : renvoi toutes les 5 s, 3 envois max, accusé = arrêt', () => {
    const o = new Outbox();
    const m = { id: 'a1', c: 'BOX' as const };
    o.add(m, 0);
    expect(o.due(RESEND_AFTER_MS - 1)).toEqual({ resend: [], failed: [] });
    expect(o.due(RESEND_AFTER_MS).resend).toEqual([m]);
    expect(o.due(RESEND_AFTER_MS + 1).resend).toEqual([]);
    expect(o.due(2 * RESEND_AFTER_MS).resend).toEqual([m]); // 3e envoi
    const last = o.due(3 * RESEND_AFTER_MS);
    expect(last.failed).toEqual([m]);
    expect(MAX_SENDS).toBe(3);
    expect(o.size).toBe(0);

    o.add({ id: 'b2', c: 'OK' }, 0);
    expect(o.ack('b2')).toBe(true);
    expect(o.ack('b2')).toBe(false);
    expect(o.due(99_999)).toEqual({ resend: [], failed: [] });
  });

  it('cadences', () => {
    expect(shouldSendState(null, 0, true)).toBe(true);
    expect(shouldSendState(0, 1999, true)).toBe(false);
    expect(shouldSendState(0, 2000, true)).toBe(true);
    expect(shouldSendState(0, 29_999, false)).toBe(false);
    expect(shouldSendState(0, 30_000, false)).toBe(true);
    expect(canSendCommand(null, 0)).toBe(true);
    expect(canSendCommand(0, 1999)).toBe(false);
    expect(canSendCommand(0, 2000)).toBe(true);
    expect(isStale(null, 0)).toBe(true);
    expect(isStale(0, 6000)).toBe(false);
    expect(isStale(0, 6001)).toBe(true);
  });

  it('backoff : 1, 2, 4, 8, 15 s puis plafond, gigue ±25 %', () => {
    const mid = () => 0.5;
    expect([0, 1, 2, 3, 4, 5, 20].map((a) => backoffMs(a, mid))).toEqual([
      1000, 2000, 4000, 8000, 15000, 15000, 15000,
    ]);
    expect(backoffMs(2, () => 0)).toBe(3000);
    expect(backoffMs(2, () => 1)).toBe(5000);
    expect(backoffMs(-3, mid)).toBe(1000);
    expect(backoffMs(1)).toBeGreaterThanOrEqual(1500);
  });
});

describe('S12 : rôle émetteur', () => {
  it('le stand n accepte que les événements du pilote, et inversement', () => {
    for (const e of ['state', 'lap', 'ack', 'end']) {
      expect(acceptsEvent('stand', e)).toBe(true);
      expect(acceptsEvent('driver', e)).toBe(false);
    }
    for (const e of ['msg', 'hello']) {
      expect(acceptsEvent('driver', e)).toBe(true);
      expect(acceptsEvent('stand', e)).toBe(false);
    }
    expect(acceptsEvent('driver', 'inconnu')).toBe(false);
    expect(acceptsEvent('driver', 'constructor')).toBe(false);
  });
});
