import { firmwareUpdateInfo, isFirmwareOutdated, LATEST_FIRMWARE } from '../ble/firmware';
import { defaultInfo } from '../ble/testing/fakeBle';
import { signalQuality } from './quality';
import { createFakeTimers } from './testing/fakeTimers';
import { createEmitter, createRateMeter, every } from './util';

describe('signalQuality', () => {
  it('applies the documented KartBox thresholds', () => {
    expect(signalQuality('kartbox', 1.5, 25)).toBe('good');
    expect(signalQuality('kartbox', 2.5, 25)).toBe('fair');
    expect(signalQuality('kartbox', 1.5, 8)).toBe('fair');
    expect(signalQuality('kartbox', 6, 25)).toBe('poor');
    expect(signalQuality('kartbox', null, 25)).toBe('poor');
    expect(signalQuality('kartbox', 1, 0)).toBe('none');
  });

  it('applies the phone and replay thresholds', () => {
    expect(signalQuality('phone', 4, 1)).toBe('good');
    expect(signalQuality('phone', 8, 1)).toBe('fair');
    expect(signalQuality('phone', 15, 1)).toBe('poor');
    expect(signalQuality('replay', null, 10)).toBe('good');
  });
});

describe('createRateMeter', () => {
  it('measures the rate over a 2 s window and decays when the stream stalls', () => {
    const m = createRateMeter(2000);
    for (let t = 0; t <= 2000; t += 40) m.push(t);
    expect(m.rate(2000)).toBe(25);
    expect(m.rate(3000)).toBeLessThan(25);
    expect(m.rate(10000)).toBe(0);
    m.reset();
    expect(m.rate(0)).toBe(0);
  });
});

describe('createEmitter', () => {
  it('isolates throwing listeners', () => {
    const e = createEmitter<number>();
    const got: number[] = [];
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    e.on(() => {
      throw new Error('bad listener');
    });
    const off = e.on((v) => got.push(v));
    e.emit(1);
    expect(got).toEqual([1]);
    expect(e.size()).toBe(2);
    off();
    e.clear();
    expect(e.size()).toBe(0);
    spy.mockRestore();
  });
});

describe('every', () => {
  it('repeats until stopped', () => {
    const t = createFakeTimers();
    let n = 0;
    const stop = every(t, 100, () => n++);
    t.advance(350);
    stop();
    t.advance(1000);
    expect(n).toBe(3);
    expect(t.pending()).toBe(0);
  });
});

describe('firmware helpers', () => {
  it('tells which update path applies', () => {
    expect(isFirmwareOutdated(null)).toBe(true);
    expect(firmwareUpdateInfo(defaultInfo()).path).toBe('upToDate');
    const old = defaultInfo({ firmware: { major: 0, minor: 9, patch: 0 } });
    expect(firmwareUpdateInfo(old)).toMatchObject({
      path: 'ota',
      current: '0.9.0',
      latest: '1.0.0',
    });
    const noDfu = defaultInfo({
      firmware: { major: 0, minor: 9, patch: 0 },
      features: { imu: true, dfu: false, logging: false },
    });
    expect(firmwareUpdateInfo(noDfu).path).toBe('usb');
    expect(firmwareUpdateInfo(null)).toMatchObject({ path: 'usb', current: null });
    expect(LATEST_FIRMWARE.major).toBe(1);
  });
});
