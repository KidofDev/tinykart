import { createBackgroundLocationController, type BackgroundProfile } from './backgroundLocation';
import type { PhoneLocation } from './PhoneGpsProvider';

function makeDriver() {
  const calls: string[] = [];
  let listener: ((locs: PhoneLocation[]) => void) | null = null;
  const d = {
    calls,
    failNext: false,
    listener: () => listener,
    async start(p: BackgroundProfile) {
      if (d.failNext) {
        d.failNext = false;
        calls.push(`fail:${p}`);
        throw new Error('foreground service not allowed');
      }
      calls.push(`start:${p}`);
    },
    async stop() {
      calls.push('stop');
    },
    setListener(l: ((locs: PhoneLocation[]) => void) | null) {
      listener = l;
    },
    emit(ts: number[]) {
      listener?.(
        ts.map((timestamp) => ({
          timestamp,
          latitude: 45,
          longitude: 4,
          altitude: null,
          accuracy: 3,
          heading: null,
          speed: null,
        })),
      );
    },
  };
  return d;
}

const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('background location controller', () => {
  it('runs the tracking profile and forwards locations', async () => {
    const d = makeDriver();
    const c = createBackgroundLocationController(d);
    const got: number[] = [];
    const release = await c.acquireTracking((l) => got.push(l.timestamp));
    expect(c.current()).toBe('tracking');
    d.emit([1, 2]);
    expect(got).toEqual([1, 2]);
    release();
    release(); // idempotent
    await settle();
    expect(d.calls).toEqual(['start:tracking', 'stop']);
    expect(d.listener()).toBeNull();
    expect(c.current()).toBeNull();
  });

  it('keep-alive uses the low-power profile and ignores locations', async () => {
    const d = makeDriver();
    const c = createBackgroundLocationController(d);
    const release = await c.acquireKeepAlive();
    expect(d.calls).toEqual(['start:keepAlive']);
    expect(() => d.emit([1])).not.toThrow();
    release();
    await settle();
    expect(d.calls).toEqual(['start:keepAlive', 'stop']);
  });

  it('shares one task: tracking wins while both are needed, stops only when nobody needs it', async () => {
    const d = makeDriver();
    const c = createBackgroundLocationController(d);
    const relKeep = await c.acquireKeepAlive(); // KartBox session
    const relTrack = await c.acquireTracking(() => undefined); // phone fallback
    expect(c.current()).toBe('tracking');
    relTrack(); // box is back: phone stops, service must stay
    await settle();
    expect(c.current()).toBe('keepAlive');
    expect(d.calls).toEqual(['start:keepAlive', 'start:tracking', 'start:keepAlive']);
    relKeep();
    await settle();
    expect(d.calls.at(-1)).toBe('stop');
  });

  it('a refused start rejects, clears the listener and keeps the previous state', async () => {
    const d = makeDriver();
    const c = createBackgroundLocationController(d);
    d.failNext = true;
    await expect(c.acquireTracking(() => undefined)).rejects.toThrow('not allowed');
    expect(d.listener()).toBeNull();
    expect(c.current()).toBeNull();

    await c.acquireKeepAlive();
    d.failNext = true;
    const got: number[] = [];
    await expect(c.acquireTracking((l) => got.push(l.timestamp))).rejects.toThrow();
    expect(c.current()).toBe('keepAlive');
    d.emit([5]);
    expect(got).toEqual([]); // the failed tracker never receives locations
  });

  it('a refused keep-alive rejects and leaves nothing running', async () => {
    const d = makeDriver();
    const c = createBackgroundLocationController(d);
    d.failNext = true;
    await expect(c.acquireKeepAlive()).rejects.toThrow();
    expect(c.current()).toBeNull();
    expect(d.listener()).toBeNull();
  });
});
