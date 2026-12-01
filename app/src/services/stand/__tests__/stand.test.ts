/** Pilot ⇄ stand over an in-memory channel pair (same rules as docs/backend/STAND.md). */
import type { TimingEvent } from '@chrono/timing-core';

import type { ClockAnchor, LiveSnapshot } from '@/stores/liveSession';

import type { ChannelStatus, StandChannel } from '../channel';
import { createStandGuest } from '../guest';
import { buildState, createStandPilot, type LiveSource } from '../pilot';

// ---------------------------------------------------------------- in-memory channels
function pair() {
  const mk = () => {
    const msg = new Set<(e: string, p: unknown) => void>();
    const st = new Set<(s: ChannelStatus) => void>();
    const pres = new Set<(n: number) => void>();
    let status: ChannelStatus = 'idle';
    let peer: ReturnType<typeof mk> | null = null;
    const sent: { event: string; payload: unknown }[] = [];
    const ch: StandChannel & {
      sent: typeof sent;
      deliver(e: string, p: unknown): void;
      setStatus(s: ChannelStatus): void;
      link(p: unknown): void;
      presence: number | null;
      roleList: string[];
      firePresence(n: number): void;
    } = {
      sent,
      presence: null,
      roleList: [],
      getStatus: () => status,
      open() {
        ch.setStatus('connected');
      },
      close() {
        ch.setStatus('idle');
      },
      setStatus(s) {
        status = s;
        for (const l of st) l(s);
      },
      send(event, payload) {
        if (status !== 'connected') return;
        sent.push({ event, payload });
        peer?.deliver(event, payload);
      },
      deliver(e, p) {
        for (const l of msg) l(e, p);
      },
      onMessage(cb) {
        msg.add(cb);
        return () => msg.delete(cb);
      },
      onStatus(cb) {
        st.add(cb);
        return () => st.delete(cb);
      },
      track() {},
      others: () => ch.presence,
      roles: () => ch.roleList,
      onPresence(cb) {
        pres.add(cb);
        return () => pres.delete(cb);
      },
      firePresence(n) {
        ch.presence = n;
        for (const l of pres) l(n);
      },
      link(p) {
        peer = p as typeof peer;
      },
    };
    return ch;
  };
  const a = mk();
  const b = mk();
  a.link(b);
  b.link(a);
  return { driver: a, stand: b };
}

// ---------------------------------------------------------------- fake live session
const lap = (n: number, timeMs: number) => ({
  n,
  startT: 0,
  endT: timeMs,
  timeMs,
  distanceM: 800,
  sectorMs: [timeMs / 2, null] as (number | null)[],
  maxSpeed: 20,
  minSpeed: 5,
  valid: true,
  fixRange: [0, 1] as [number, number],
});

function fakeLive() {
  const listeners = new Set<(e: TimingEvent) => void>();
  const live = {
    snap: { phase: 'timing', laps: [] as ReturnType<typeof lap>[] } as unknown as LiveSnapshot,
    anchor: { running: true, lapMs: 10_000, at: 1000, rate: 1 } as ClockAnchor,
    perf: 1000,
    getSnapshot() {
      return live.snap;
    },
    getAnchor() {
      return live.anchor;
    },
    onEvent(cb: (e: TimingEvent) => void) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    emit(e: TimingEvent) {
      for (const l of listeners) l(e);
    },
  };
  return live satisfies LiveSource & Record<string, unknown>;
}

function setup() {
  const { driver, stand } = pair();
  const live = fakeLive();
  let t = 1_000_000;
  const clock = { now: () => t, advance: (ms: number) => (t += ms) };
  const pilot = createStandPilot({
    channel: driver,
    live,
    now: clock.now,
    perfNow: () => live.perf,
    setInterval: () => 0,
    clearInterval: () => {},
    setTimeout: (fn) => fn(),
  });
  const guest = createStandGuest({
    channel: stand,
    now: clock.now,
    setInterval: () => 0,
    clearInterval: () => {},
  });
  return { driver, stand, live, clock, pilot, guest };
}

describe('buildState', () => {
  it('lap in progress, best and last lap in whole ms', () => {
    const snap = {
      phase: 'timing',
      laps: [lap(1, 62_000.4), lap(2, 61_500)],
    } as unknown as LiveSnapshot;
    expect(buildState(snap, { running: true, lapMs: 10_000, at: 1000, rate: 1 }, 1500)).toEqual({
      n: 3,
      el: 10_500,
      last: 61_500,
      best: 61_500,
      run: 1,
    });
  });
  it('stopped: no running clock, no lap number before the start', () => {
    const snap = { phase: 'locating', laps: [] } as unknown as LiveSnapshot;
    expect(buildState(snap, { running: false, lapMs: 0, at: 0, rate: 1 }, 5000)).toEqual({
      n: 0,
      el: 0,
      last: null,
      best: null,
      run: 0,
    });
  });
});

describe('pilot', () => {
  it('sends nothing while nobody is watching, then a state as soon as the stand arrives', () => {
    const { driver, pilot } = setup();
    driver.presence = 0;
    pilot.start();
    driver.sent.length = 0;
    // tick via presence: nobody → silent
    driver.firePresence(0);
    expect(driver.sent).toHaveLength(0);
    driver.firePresence(1);
    expect(driver.sent.map((m) => m.event)).toEqual(['state']);
  });

  it('answers hello with a state, and each finished lap with lap + state', () => {
    const { driver, stand, live, pilot } = setup();
    pilot.start();
    stand.open();
    driver.sent.length = 0;
    stand.send('hello', {});
    expect(driver.sent.map((m) => m.event)).toEqual(['state']);
    driver.sent.length = 0;
    live.snap = { phase: 'timing', laps: [lap(1, 61_000)] } as unknown as LiveSnapshot;
    live.emit({ type: 'lap', t: 1, lap: lap(1, 61_000), isBest: true, deltaMs: null });
    expect(driver.sent.map((m) => m.event)).toEqual(['lap', 'state']);
    expect(driver.sent[0]!.payload).toEqual({
      n: 1,
      ms: 61_000,
      s: [30_500, null],
      b: true,
      d: null,
    });
  });

  it('delivers a command once (repeats are acknowledged again but not shown again); invalid ones are ignored', () => {
    const { driver, stand, pilot } = setup();
    const got: string[] = [];
    pilot.onCommand((c) => got.push(c.c));
    pilot.start();
    stand.open();
    driver.sent.length = 0;
    stand.send('msg', { id: 'a1', c: 'BOX' });
    stand.send('msg', { id: 'a1', c: 'BOX' });
    stand.send('msg', { id: 'a2', c: 'TXT' }); // TXT without text: invalid
    stand.send('msg', { id: 'a3', c: 'PUSH', extra: 1 }); // unknown key
    expect(got).toEqual(['BOX']);
    expect(driver.sent.filter((m) => m.event === 'ack')).toEqual([
      { event: 'ack', payload: { id: 'a1' } },
      { event: 'ack', payload: { id: 'a1' } },
    ]);
  });

  it('ignores a driver-only event sent by the other side (roles are enforced by the app)', () => {
    const { driver, pilot } = setup();
    const got: unknown[] = [];
    pilot.onCommand((c) => got.push(c));
    pilot.start();
    driver.deliver('state', { n: 1, el: 1, last: null, best: null, run: 1 });
    driver.deliver('end', {});
    expect(got).toEqual([]);
  });

  it('stop() tells the stand the session is over', () => {
    const { driver, pilot } = setup();
    pilot.start();
    driver.sent.length = 0;
    pilot.stop();
    expect(driver.sent.map((m) => m.event)).toEqual(['end']);
    expect(driver.getStatus()).toBe('idle');
  });
});

describe('guest', () => {
  it('follows the pilot: state, laps, staleness after 6 s, end', () => {
    const { driver, live, clock, pilot, guest } = setup();
    pilot.start();
    guest.start();
    driver.firePresence(1);
    expect(guest.getView().state).toMatchObject({ n: 1, run: 1 });
    expect(guest.isStale()).toBe(false);
    live.emit({ type: 'lap', t: 1, lap: lap(1, 61_000), isBest: true, deltaMs: null });
    expect(guest.getView().laps.map((l) => l.n)).toEqual([1]);
    clock.advance(6001);
    expect(guest.isStale()).toBe(true);
    pilot.stop();
    expect(guest.getView().ended).toBe(true);
  });

  it('asks for a state when it connects (hello) and ignores invalid or misrouted messages', () => {
    const { stand, guest } = setup();
    guest.start();
    stand.deliver('state', { n: -5, el: 0, last: null, best: null, run: 1 }); // invalid
    stand.deliver('msg', { id: 'x', c: 'BOX' }); // a stand does not receive stand messages
    expect(guest.getView().state).toBeNull();
    expect(stand.getStatus()).toBe('connected');
    expect(stand.sent.map((m) => m.event)).toEqual(['hello']); // asks for a fresh state on connecting
  });

  it('A2: flags the display as unverified when several devices claim to be the pilot', () => {
    const { stand, guest } = setup();
    guest.start();
    expect(guest.getView().unverified).toBe(false);
    stand.roleList = ['driver', 'stand'];
    stand.firePresence(1);
    expect(guest.getView().unverified).toBe(false);
    stand.roleList = ['driver', 'driver', 'stand']; // a guest announced itself as a driver
    stand.firePresence(2);
    expect(guest.getView().unverified).toBe(true);
    stand.roleList = ['driver', 'stand'];
    stand.firePresence(1);
    expect(guest.getView().unverified).toBe(false);
  });

  it('commands: one every 2 s, re-sent every 5 s up to 3 times, then "not received"', () => {
    const { stand, clock, guest } = setup();
    guest.start(); // no pilot on the other side: nobody acknowledges
    expect(guest.send('BOX')).toBe(true);
    expect(guest.send('PUSH')).toBe(false); // too soon
    expect(guest.cooldownMs()).toBeGreaterThan(0);
    clock.advance(2000);
    expect(guest.send('TXT', 'x'.repeat(21))).toBe(false); // too long
    expect(guest.send('TXT', 'Gaz !')).toBe(true);
    const sentTimes = () =>
      stand.sent.filter((m) => (m.payload as { c?: string }).c === 'BOX').length;
    expect(sentTimes()).toBe(1);
    clock.advance(3000);
    guest.tick();
    expect(sentTimes()).toBe(2); // 5 s after the first send
    clock.advance(5000);
    guest.tick();
    expect(sentTimes()).toBe(3);
    clock.advance(5000);
    guest.tick();
    expect(sentTimes()).toBe(3);
    const box = guest.getView().commands.find((c) => c.c === 'BOX')!;
    expect(box.status).toBe('failed');
  });

  it('an acknowledged command is marked as received and not re-sent', () => {
    const { driver, stand, clock, pilot, guest } = setup();
    pilot.start();
    guest.start();
    driver.firePresence(1);
    guest.send('BOX');
    expect(guest.getView().commands[0]!.status).toBe('acked');
    clock.advance(6000);
    guest.tick();
    expect(stand.sent.filter((m) => m.event === 'msg')).toHaveLength(1);
  });
});
