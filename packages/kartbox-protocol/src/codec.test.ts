import {
  DFU_MAGIC,
  FRAME_LEN,
  KARTBOX_UUIDS,
  OPCODE,
  RESET_MAGIC,
  decodeCommand,
  decodeImu,
  decodeInfo,
  decodePosition,
  decodeStatus,
  encodeCommand,
  encodeImu,
  encodeInfo,
  encodePosition,
  encodeStatus,
  type Command,
  type InfoFrame,
  type PositionFrame,
} from './index';
import { NAV_PVT_FRAME_HEX, PACKBLE_VECTORS, bytesToHex, hexToBytes } from './vectors';

describe('UUIDs', () => {
  it('follow the 8f1e000X base', () => {
    expect(KARTBOX_UUIDS.service).toBe('8f1e0001-6b5d-4c2e-9a1f-4b6172744278');
    expect(KARTBOX_UUIDS.imu).toBe('8f1e0006-6b5d-4c2e-9a1f-4b6172744278');
  });
});

describe('position frame (0002)', () => {
  it('decodes the firmware packBle vectors', () => {
    const [a, b, c] = PACKBLE_VECTORS.map((v) => decodePosition(hexToBytes(v.hex)));
    expect(a).toEqual({
      iTOW: 345600000,
      lat: 48.8566123,
      lon: 2.3522219,
      speed: 12.34,
      heading: 270.12,
      hAcc: 0.8,
      sats: 17,
      fixType: 3,
      fixOk: true,
      seq: 42,
    });
    expect(b).toEqual({
      iTOW: 604799960,
      lat: -34.6037232,
      lon: -58.3815591,
      speed: 655.35,
      heading: 359.99,
      hAcc: 25.5,
      sats: 31,
      fixType: 2,
      fixOk: false,
      seq: 255,
    });
    expect(c).toMatchObject({ speed: 0, heading: 270, fixType: 0, fixOk: false, seq: 0 });
  });

  it('re-encodes each vector byte for byte', () => {
    for (const v of PACKBLE_VECTORS) {
      const f = decodePosition(hexToBytes(v.hex));
      expect(f).not.toBeNull();
      expect(bytesToHex(encodePosition(f as PositionFrame))).toBe(v.hex);
    }
  });

  it('round-trips arbitrary values within resolution', () => {
    const f: PositionFrame = {
      iTOW: 123456789,
      lat: -45.1234567,
      lon: 170.7654321,
      speed: 33.33,
      heading: 12.34,
      hAcc: 1.2,
      sats: 24,
      fixType: 3,
      fixOk: true,
      seq: 7,
    };
    const bytes = encodePosition(f);
    expect(bytes.byteLength).toBe(FRAME_LEN.position);
    expect(decodePosition(bytes)).toEqual(f);
  });

  it('clamps and normalises out-of-range inputs', () => {
    const f = decodePosition(
      encodePosition({
        iTOW: Number.NaN,
        lat: 95,
        lon: -200,
        speed: 1000,
        heading: -0.01,
        hAcc: 99,
        sats: 300,
        fixType: 20,
        fixOk: false,
        seq: 256 + 3,
      }),
    );
    expect(f).toEqual({
      iTOW: 0,
      lat: 90,
      lon: -180,
      speed: 655.35,
      heading: 359.99,
      hAcc: 25.5,
      sats: 255,
      fixType: 15,
      fixOk: false,
      seq: 3,
    });
    expect(decodePosition(encodePosition({ ...(f as PositionFrame), heading: 360 }))?.heading).toBe(
      0,
    );
    expect(decodePosition(encodePosition({ ...(f as PositionFrame), speed: -3 }))?.speed).toBe(0);
  });

  it('rejects short buffers and ignores trailing bytes', () => {
    expect(decodePosition(new Uint8Array(19))).toBeNull();
    const long = new Uint8Array(24);
    long.set(hexToBytes(PACKBLE_VECTORS[0]?.hex ?? ''));
    expect(decodePosition(long)?.seq).toBe(42);
  });

  it('honours the byteOffset of a sub-array', () => {
    const big = new Uint8Array(30);
    big.set(hexToBytes(PACKBLE_VECTORS[0]?.hex ?? ''), 5);
    expect(decodePosition(big.subarray(5))?.lat).toBe(48.8566123);
  });

  it('carries the same values as the NAV-PVT frame used by the C++ test', () => {
    const fr = hexToBytes(NAV_PVT_FRAME_HEX);
    expect(fr.byteLength).toBe(100);
    const dv = new DataView(fr.buffer, 6);
    const v = PACKBLE_VECTORS[0]?.pvt;
    expect(dv.getUint32(0, true)).toBe(v?.iTOW);
    expect(dv.getInt32(28, true)).toBe(v?.lat);
    expect(dv.getInt32(24, true)).toBe(v?.lon);
    expect(dv.getInt32(64, true)).toBe(v?.headMot);
    // Fletcher-8 over class..payload
    let a = 0;
    let b = 0;
    for (let i = 2; i < 98; i++) {
      a = (a + (fr[i] ?? 0)) & 0xff;
      b = (b + a) & 0xff;
    }
    expect([a, b]).toEqual([fr[98], fr[99]]);
  });
});

describe('status frame (0004)', () => {
  it('decodes [pct, charging, mV LE]', () => {
    expect(decodeStatus(Uint8Array.from([87, 1, 0x7a, 0x10]))).toEqual({
      batteryPct: 87,
      charging: true,
      batteryMv: 4218,
    });
    expect(decodeStatus(new Uint8Array(3))).toBeNull();
  });
  it('round-trips and clamps', () => {
    const s = { batteryPct: 12, charging: false, batteryMv: 3650 };
    expect(decodeStatus(encodeStatus(s))).toEqual(s);
    expect(decodeStatus(encodeStatus({ batteryPct: 140, charging: true, batteryMv: -1 }))).toEqual({
      batteryPct: 100,
      charging: true,
      batteryMv: 0,
    });
  });
});

describe('info frame (0005)', () => {
  const info: InfoFrame = {
    protocolVersion: 1,
    firmware: { major: 1, minor: 0, patch: 0 },
    hardwareRev: 1,
    features: { imu: true, dfu: true, logging: false },
    gpsRateHz: 25,
    gnssMask: 15,
    imuEnabled: true,
  };
  it('matches the documented example', () => {
    expect(bytesToHex(encodeInfo(info))).toBe('01010000010319' + '0f0100');
  });
  it('round-trips', () => {
    expect(decodeInfo(encodeInfo(info))).toEqual(info);
    const other: InfoFrame = {
      ...info,
      features: { imu: false, dfu: false, logging: true },
      imuEnabled: false,
    };
    expect(decodeInfo(encodeInfo(other))).toEqual(other);
  });
  it('rejects short buffers', () => {
    expect(decodeInfo(new Uint8Array(9))).toBeNull();
  });
});

describe('IMU frame (0006)', () => {
  it('decodes mG and 0.1 deg/s', () => {
    const b = hexToBytes('0070991418fce8031004cc01f6ffe803');
    expect(decodeImu(b)).toEqual({
      iTOW: 345600000,
      ax: -1,
      ay: 1,
      az: 1.04,
      gx: 46,
      gy: -1,
      gz: 100,
    });
  });
  it('round-trips and saturates at int16', () => {
    const f = { iTOW: 1000, ax: 0.123, ay: -0.456, az: 0.981, gx: 12.3, gy: -45.6, gz: 0 };
    expect(decodeImu(encodeImu(f))).toEqual(f);
    const sat = decodeImu(
      encodeImu({ iTOW: 1, ax: 40, ay: -40, az: Number.NaN, gx: 4000, gy: -4000, gz: 0 }),
    );
    expect(sat).toEqual({
      iTOW: 1,
      ax: 32.767,
      ay: -32.768,
      az: 0,
      gx: 3276.7,
      gy: -3276.8,
      gz: 0,
    });
  });
  it('rejects short buffers', () => {
    expect(decodeImu(new Uint8Array(15))).toBeNull();
  });
});

describe('commands (0003)', () => {
  const hex = (c: Command, v: number) => bytesToHex(encodeCommand(c, v));

  it('encodes v0 setRate as the legacy 2-byte frame', () => {
    expect(hex({ type: 'setRate', hz: 25, gnssMask: 15 }, 0)).toBe('190f');
    expect(hex({ type: 'setRate', hz: 10, gnssMask: 1 }, 0)).toBe('0a01');
  });
  it('clamps rate and fixes an empty mask', () => {
    expect(hex({ type: 'setRate', hz: 50, gnssMask: 0 }, 0)).toBe('1901');
    expect(hex({ type: 'setRate', hz: 0, gnssMask: 0xff }, 1)).toBe('a1010f');
    expect(hex({ type: 'setRate', hz: Number.NaN, gnssMask: 2 }, 1)).toBe('a10102');
  });
  it('refuses v1-only commands on v0 boxes', () => {
    expect(() => encodeCommand({ type: 'imu', enabled: true }, 0)).toThrow('unsupported');
    expect(() => encodeCommand({ type: 'enterDfu' }, 0)).toThrow('unsupported');
  });
  it('encodes v1 opcodes', () => {
    expect(hex({ type: 'setRate', hz: 25, gnssMask: 15 }, 1)).toBe('a1190f');
    expect(hex({ type: 'imu', enabled: true }, 1)).toBe('a20100');
    expect(hex({ type: 'imu', enabled: false }, 1)).toBe('a20000');
    expect(hex({ type: 'enterDfu' }, 1)).toBe('a34446');
    expect(hex({ type: 'factoryReset' }, 1)).toBe('a45253');
  });
  it('decodeCommand mirrors the firmware parser', () => {
    const all: Command[] = [
      { type: 'setRate', hz: 10, gnssMask: 3 },
      { type: 'imu', enabled: true },
      { type: 'imu', enabled: false },
      { type: 'enterDfu' },
      { type: 'factoryReset' },
    ];
    for (const c of all) expect(decodeCommand(encodeCommand(c, 1))).toEqual(c);
    expect(decodeCommand(Uint8Array.from([25, 15]))).toEqual({
      type: 'setRate',
      hz: 25,
      gnssMask: 15,
    });
    // invalid inputs
    expect(decodeCommand(new Uint8Array(1))).toBeNull();
    expect(decodeCommand(Uint8Array.from([0, 15]))).toBeNull();
    expect(decodeCommand(Uint8Array.from([26, 15]))).toBeNull();
    expect(decodeCommand(Uint8Array.from([10, 0xf0]))).toBeNull();
    expect(decodeCommand(Uint8Array.from([OPCODE.setRate, 10]))).toBeNull();
    expect(decodeCommand(Uint8Array.from([OPCODE.setRate, 30, 1]))).toBeNull();
    expect(decodeCommand(Uint8Array.from([OPCODE.setRate, 10, 0]))).toBeNull();
    expect(decodeCommand(Uint8Array.from([OPCODE.enterDfu, DFU_MAGIC[0], 0]))).toBeNull();
    expect(decodeCommand(Uint8Array.from([OPCODE.factoryReset, RESET_MAGIC[0], 0]))).toBeNull();
    expect(decodeCommand(Uint8Array.from([0xaf, 0, 0]))).toBeNull();
  });
});
