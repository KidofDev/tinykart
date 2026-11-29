import type { GpsFix } from '@chrono/timing-core';

import type { GpsSourceStatus } from '../contracts';
import { createPhoneGpsProvider, toPhoneFix } from './PhoneGpsProvider';
import { createFakeTimers, type FakeTimers } from './testing/fakeTimers';
import { createFakeLocationApi, type FakeLocationApi } from './testing/fakes';

let timers: FakeTimers;
let api: FakeLocationApi;
const T0 = 1_750_000_000_000;

beforeEach(() => {
  timers = createFakeTimers(0);
  api = createFakeLocationApi();
});

function make(background = true) {
  const p = createPhoneGpsProvider({ api, timers, background });
  const fixes: GpsFix[] = [];
  const statuses: GpsSourceStatus[] = [];
  p.onFix((f) => fixes.push(f));
  p.onStatus((s) => statuses.push(s));
  return { p, fixes, statuses };
}

describe('toPhoneFix', () => {
  it('maps expo-location fields and treats -1 (iOS) as unknown', () => {
    const base = { timestamp: T0, latitude: 45, longitude: 4, altitude: 200 };
    expect(toPhoneFix({ ...base, accuracy: 3, heading: 370, speed: 12 })).toEqual({
      t: T0,
      lat: 45,
      lon: 4,
      speed: 12,
      heading: 10,
      hAcc: 3,
      alt: 200,
      sats: null,
      fixType: null,
      source: 'phone',
    });
    const unknown = toPhoneFix({ ...base, accuracy: -1, heading: -1, speed: -1 });
    expect([unknown.speed, unknown.heading, unknown.hAcc]).toEqual([null, null, null]);
    expect(toPhoneFix({ ...base, accuracy: null, heading: 90, speed: 0.2 }).heading).toBeNull();
  });
});

describe('PhoneGpsProvider', () => {
  it('watches in the foreground when background permission is missing', async () => {
    const { p, fixes, statuses } = make();
    await p.start();
    expect(api.mode).toBe('watch');
    expect(p.mode()).toBe('foreground');
    api.push({ timestamp: T0 });
    timers.advance(1000);
    api.push({ timestamp: T0 + 1000 });
    timers.advance(1000);
    api.push({ timestamp: T0 + 2000 });
    expect(fixes.map((f) => f.t)).toEqual([T0, T0 + 1000, T0 + 2000]);
    expect(statuses.at(-1)).toMatchObject({ kind: 'phone', state: 'active' });
    timers.advance(500);
    expect(statuses.at(-1)?.quality).toBe('good');
  });

  it('uses background updates (foreground service) when already permitted', async () => {
    api.background = true;
    const { p } = make();
    await p.start();
    expect(api.mode).toBe('background');
    expect(p.mode()).toBe('background');
    await p.stop();
    expect(api.mode).toBe('none');
    expect(p.mode()).toBe('off');
  });

  it('never uses background updates when disabled', async () => {
    api.background = true;
    const { p } = make(false);
    await p.start();
    expect(api.mode).toBe('watch');
  });

  it('drops duplicate and out-of-order locations (background batches)', async () => {
    const { p, fixes } = make();
    await p.start();
    api.push({ timestamp: T0 + 1000 });
    api.push({ timestamp: T0 + 1000 });
    api.push({ timestamp: T0 });
    api.push({ timestamp: T0 + 2000 });
    expect(fixes.map((f) => f.t)).toEqual([T0 + 1000, T0 + 2000]);
  });

  it('reports a refused permission as an error state', async () => {
    api.foreground = false;
    const { p, statuses } = make();
    await p.start();
    expect(statuses.at(-1)).toMatchObject({ state: 'error', error: 'permissionDenied' });
  });

  it('reports watch errors', async () => {
    const { p, statuses } = make();
    await p.start();
    api.fail('location unavailable');
    expect(statuses.at(-1)).toMatchObject({ state: 'error', error: 'location unavailable' });
  });

  it('goes lost after 3 s without location', async () => {
    const { p, statuses } = make();
    await p.start();
    api.push({ timestamp: T0 });
    timers.advance(3500);
    expect(statuses.at(-1)?.state).toBe('lost');
  });

  it('stop() unsubscribes; a stop during start cancels the subscription', async () => {
    const { p, fixes } = make();
    await p.start();
    await p.stop();
    expect(api.unsubscribed).toBe(1);
    api.push({ timestamp: T0 });
    expect(fixes).toHaveLength(0);

    const starting = p.start();
    await p.stop();
    await starting;
    expect(api.mode).toBe('none');
    expect(api.unsubscribed).toBe(2);
  });
});
