/**
 * Byte-level codec for the KartBox BLE frames. Little-endian everywhere.
 * Layouts are documented in ../README.md and mirrored by firmware/KartBox_XIAO/{ubx,kbproto}.h.
 * Decoders return null on short buffers and ignore trailing bytes (forward compatibility).
 */
import type { Command, ImuFrame, InfoFrame, PositionFrame, StatusFrame } from './index';

export const FRAME_LEN = { position: 20, status: 4, info: 10, imu: 16 } as const;

/** First byte of a v1 command. A v0 command starts with the rate (1..25), never >= 0xA0. */
export const OPCODE = { setRate: 0xa1, imu: 0xa2, enterDfu: 0xa3, factoryReset: 0xa4 } as const;
/** Magic arguments that make destructive commands hard to trigger by accident. */
export const DFU_MAGIC = [0x44, 0x46] as const; // "DF"
export const RESET_MAGIC = [0x52, 0x53] as const; // "RS"

export const FEATURE = { imu: 1, dfu: 2, logging: 4 } as const;
/** Byte 8 of the info frame (v1.0 firmware): bit0 = IMU streaming currently enabled. */
export const INFO_FLAG_IMU_ON = 1;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const view = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength);
const finiteOr0 = (v: number) => (Number.isFinite(v) ? v : 0);

// ------------------------------------------------------------------ position (0002, v0 = v1)
export function decodePosition(data: Uint8Array): PositionFrame | null {
  if (data.byteLength < FRAME_LEN.position) return null;
  const dv = view(data);
  const fl = dv.getUint8(18);
  return {
    iTOW: dv.getUint32(0, true),
    lat: dv.getInt32(4, true) / 1e7,
    lon: dv.getInt32(8, true) / 1e7,
    speed: dv.getUint16(12, true) / 100,
    heading: dv.getUint16(14, true) / 100,
    hAcc: dv.getUint8(16) / 10,
    sats: dv.getUint8(17),
    fixType: fl & 0x0f,
    fixOk: (fl & 0x10) !== 0,
    seq: dv.getUint8(19),
  };
}

export function encodePosition(f: PositionFrame): Uint8Array {
  const out = new Uint8Array(FRAME_LEN.position);
  const dv = view(out);
  dv.setUint32(0, finiteOr0(f.iTOW) >>> 0, true);
  dv.setInt32(4, clamp(Math.round(finiteOr0(f.lat) * 1e7), -900000000, 900000000), true);
  dv.setInt32(8, clamp(Math.round(finiteOr0(f.lon) * 1e7), -1800000000, 1800000000), true);
  dv.setUint16(12, clamp(Math.round(finiteOr0(f.speed) * 100), 0, 0xffff), true);
  let h = Math.round(finiteOr0(f.heading) * 100) % 36000;
  if (h < 0) h += 36000;
  dv.setUint16(14, h, true);
  dv.setUint8(16, clamp(Math.round(finiteOr0(f.hAcc) * 10), 0, 255));
  dv.setUint8(17, clamp(Math.round(finiteOr0(f.sats)), 0, 255));
  dv.setUint8(18, (clamp(f.fixType | 0, 0, 15) & 0x0f) | (f.fixOk ? 0x10 : 0));
  dv.setUint8(19, f.seq & 0xff);
  return out;
}

// ------------------------------------------------------------------ status (0004)
export function decodeStatus(data: Uint8Array): StatusFrame | null {
  if (data.byteLength < FRAME_LEN.status) return null;
  const dv = view(data);
  return {
    batteryPct: dv.getUint8(0),
    charging: dv.getUint8(1) !== 0,
    batteryMv: dv.getUint16(2, true),
  };
}

export function encodeStatus(s: StatusFrame): Uint8Array {
  const out = new Uint8Array(FRAME_LEN.status);
  const dv = view(out);
  dv.setUint8(0, clamp(Math.round(s.batteryPct), 0, 100));
  dv.setUint8(1, s.charging ? 1 : 0);
  dv.setUint16(2, clamp(Math.round(s.batteryMv), 0, 0xffff), true);
  return out;
}

// ------------------------------------------------------------------ info (0005, v1)
export function decodeInfo(data: Uint8Array): InfoFrame | null {
  if (data.byteLength < FRAME_LEN.info) return null;
  const dv = view(data);
  const feat = dv.getUint8(5);
  return {
    protocolVersion: dv.getUint8(0),
    firmware: { major: dv.getUint8(1), minor: dv.getUint8(2), patch: dv.getUint8(3) },
    hardwareRev: dv.getUint8(4),
    features: {
      imu: (feat & FEATURE.imu) !== 0,
      dfu: (feat & FEATURE.dfu) !== 0,
      logging: (feat & FEATURE.logging) !== 0,
    },
    gpsRateHz: dv.getUint8(6),
    gnssMask: dv.getUint8(7),
    imuEnabled: (dv.getUint8(8) & INFO_FLAG_IMU_ON) !== 0,
  };
}

export function encodeInfo(i: InfoFrame): Uint8Array {
  const out = new Uint8Array(FRAME_LEN.info);
  out[0] = i.protocolVersion & 0xff;
  out[1] = i.firmware.major & 0xff;
  out[2] = i.firmware.minor & 0xff;
  out[3] = i.firmware.patch & 0xff;
  out[4] = i.hardwareRev & 0xff;
  out[5] =
    (i.features.imu ? FEATURE.imu : 0) |
    (i.features.dfu ? FEATURE.dfu : 0) |
    (i.features.logging ? FEATURE.logging : 0);
  out[6] = i.gpsRateHz & 0xff;
  out[7] = i.gnssMask & 0xff;
  out[8] = i.imuEnabled ? INFO_FLAG_IMU_ON : 0;
  out[9] = 0;
  return out;
}

// ------------------------------------------------------------------ IMU (0006, v1)
export function decodeImu(data: Uint8Array): ImuFrame | null {
  if (data.byteLength < FRAME_LEN.imu) return null;
  const dv = view(data);
  return {
    iTOW: dv.getUint32(0, true),
    ax: dv.getInt16(4, true) / 1000,
    ay: dv.getInt16(6, true) / 1000,
    az: dv.getInt16(8, true) / 1000,
    gx: dv.getInt16(10, true) / 10,
    gy: dv.getInt16(12, true) / 10,
    gz: dv.getInt16(14, true) / 10,
  };
}

export function encodeImu(f: ImuFrame): Uint8Array {
  const out = new Uint8Array(FRAME_LEN.imu);
  const dv = view(out);
  const i16 = (v: number, scale: number) => clamp(Math.round(finiteOr0(v) * scale), -32768, 32767);
  dv.setUint32(0, finiteOr0(f.iTOW) >>> 0, true);
  dv.setInt16(4, i16(f.ax, 1000), true);
  dv.setInt16(6, i16(f.ay, 1000), true);
  dv.setInt16(8, i16(f.az, 1000), true);
  dv.setInt16(10, i16(f.gx, 10), true);
  dv.setInt16(12, i16(f.gy, 10), true);
  dv.setInt16(14, i16(f.gz, 10), true);
  return out;
}

// ------------------------------------------------------------------ commands (0003)
const rateArgs = (hz: number, mask: number): [number, number] => {
  const r = clamp(Math.round(finiteOr0(hz)), 1, 25);
  const m = mask & 0x0f;
  return [r, m === 0 ? 1 : m];
};

/**
 * v0 boxes only understand setRate (legacy 2-byte frame); any other command throws
 * `Error('unsupported')`. Rate is clamped to 1..25 Hz, an empty GNSS mask becomes GPS only.
 */
export function encodeCommand(cmd: Command, protocolVersion: number): Uint8Array {
  if (protocolVersion < 1) {
    if (cmd.type !== 'setRate') throw new Error('unsupported');
    return Uint8Array.from(rateArgs(cmd.hz, cmd.gnssMask));
  }
  switch (cmd.type) {
    case 'setRate':
      return Uint8Array.from([OPCODE.setRate, ...rateArgs(cmd.hz, cmd.gnssMask)]);
    case 'imu':
      return Uint8Array.from([OPCODE.imu, cmd.enabled ? 1 : 0, 0]);
    case 'enterDfu':
      return Uint8Array.from([OPCODE.enterDfu, ...DFU_MAGIC]);
    case 'factoryReset':
      return Uint8Array.from([OPCODE.factoryReset, ...RESET_MAGIC]);
  }
}

/** Box-side parser (used by tests and fake devices; mirrors kbproto.h::parseCommand). */
export function decodeCommand(data: Uint8Array): Command | null {
  const b0 = data[0];
  const b1 = data[1];
  const b2 = data[2];
  if (b0 === undefined || b1 === undefined) return null;
  if (b0 < 0xa0) {
    if (b0 < 1 || b0 > 25 || (b1 & 0x0f) === 0) return null;
    return { type: 'setRate', hz: b0, gnssMask: b1 & 0x0f };
  }
  if (b2 === undefined) return null;
  switch (b0) {
    case OPCODE.setRate:
      if (b1 < 1 || b1 > 25 || (b2 & 0x0f) === 0) return null;
      return { type: 'setRate', hz: b1, gnssMask: b2 & 0x0f };
    case OPCODE.imu:
      return { type: 'imu', enabled: b1 !== 0 };
    case OPCODE.enterDfu:
      return b1 === DFU_MAGIC[0] && b2 === DFU_MAGIC[1] ? { type: 'enterDfu' } : null;
    case OPCODE.factoryReset:
      return b1 === RESET_MAGIC[0] && b2 === RESET_MAGIC[1] ? { type: 'factoryReset' } : null;
    default:
      return null;
  }
}
