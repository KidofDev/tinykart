/**
 * CONTRACT — @chrono/kartbox-protocol. Pure TS (DataView / Uint8Array), no BLE library.
 * Owned by the `hardware` agent; the shapes below are frozen (see .team/CONTRACTS.md).
 * Full byte-level spec: packages/kartbox-protocol/README.md (written by `hardware`).
 *
 * Protocol versions
 *  - v0: boxes flashed before the rebuild. Characteristics 0002/0003/0004 only.
 *  - v1: adds 0005 (info, read) and 0006 (IMU, notify), and opcode commands on 0003.
 *    v1 keeps every v0 frame byte-identical, so old apps keep working.
 *  Detection: 0005 present → read it; absent → v0.
 */

const uuid = (x: string) => `8f1e${x}-6b5d-4c2e-9a1f-4b6172744278`;

export const KARTBOX_UUIDS = {
  service: uuid('0001'),
  /** notify, 20 bytes: position (v0 layout, unchanged in v1) */
  position: uuid('0002'),
  /** write: v0 [hz, mask] (2 bytes) | v1 [opcode, ...args] (>= 3 bytes, first byte >= 0xA0) */
  command: uuid('0003'),
  /** notify every 5 s, 4 bytes: [pct, charging, mV lo, mV hi] */
  status: uuid('0004'),
  /** v1 read: device info */
  info: uuid('0005'),
  /** v1 notify, 16 bytes: IMU averaged over each GPS epoch */
  imu: uuid('0006'),
} as const;

export const BATTERY_SERVICE_UUID = '0000180f-0000-1000-8000-00805f9b34fb';
export const KARTBOX_NAME_PREFIX = 'KartBox';

export const GNSS = { GPS: 1, GALILEO: 2, BEIDOU: 4, GLONASS: 8, ALL: 15 } as const;

export interface PositionFrame {
  iTOW: number; // ms of GPS week
  lat: number; // degrees
  lon: number; // degrees
  speed: number; // m/s
  heading: number; // degrees
  hAcc: number; // metres (capped at 25.5)
  sats: number;
  fixType: number; // 0..5
  fixOk: boolean; // gnssFixOK flag
  seq: number; // 0..255, wraps
}

export interface StatusFrame {
  batteryPct: number;
  charging: boolean;
  batteryMv: number;
}

export interface InfoFrame {
  protocolVersion: number; // 1
  firmware: { major: number; minor: number; patch: number };
  hardwareRev: number;
  /** bit0 IMU, bit1 DFU, bit2 flash logging */
  features: { imu: boolean; dfu: boolean; logging: boolean };
  gpsRateHz: number;
  gnssMask: number;
  /** v1.0+: IMU streaming currently enabled (byte 8 bit 0). Optional addition. */
  imuEnabled?: boolean;
}

export interface ImuFrame {
  iTOW: number; // aligned with the PVT epoch it follows
  ax: number; // G
  ay: number;
  az: number;
  gx: number; // deg/s
  gy: number;
  gz: number;
}

export type Command =
  | { type: 'setRate'; hz: number; gnssMask: number }
  | { type: 'imu'; enabled: boolean }
  | { type: 'enterDfu' }
  | { type: 'factoryReset' };

// ------------------------------------------------------------------ implementation
// Bodies live in small modules (covered by the tests); this file keeps the frozen surface.
export {
  /** Returns null when the buffer is shorter than 20 bytes. */
  decodePosition,
  encodePosition,
  decodeStatus,
  decodeInfo,
  decodeImu,
  /** v0 boxes only understand setRate (encoded as the legacy 2-byte frame). */
  encodeCommand,
  // additions (box side / fakes / tests)
  encodeStatus,
  encodeInfo,
  encodeImu,
  decodeCommand,
  FRAME_LEN,
  OPCODE,
  FEATURE,
  DFU_MAGIC,
  RESET_MAGIC,
  INFO_FLAG_IMU_ON,
} from './codec';
/** Counts lost frames from the wrapping seq counter. */
export { createSeqTracker } from './seq';
/** base64 helpers (react-native-ble-plx transports values as base64). */
export { fromBase64, toBase64 } from './base64';
