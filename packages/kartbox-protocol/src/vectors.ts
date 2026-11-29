/**
 * Fixed test vectors shared with the firmware PC test (firmware/test/test_ubx.cpp).
 * Each `hex` is exactly what `ubx::packBle(pvt, seq, out)` produces for `pvt`.
 * Change them only together with the C++ test.
 */
export interface PvtVector {
  name: string;
  /** raw UBX-NAV-PVT fields (u-blox units) */
  pvt: {
    iTOW: number;
    lat: number; // 1e-7 deg
    lon: number; // 1e-7 deg
    gSpeed: number; // mm/s
    headMot: number; // 1e-5 deg
    hAcc: number; // mm
    numSV: number;
    fixType: number;
    flags: number;
  };
  seq: number;
  hex: string;
}

export const PACKBLE_VECTORS: readonly PvtVector[] = [
  {
    name: 'nominal 3D fix, Paris',
    pvt: {
      iTOW: 345600000,
      lat: 488566123,
      lon: 23522219,
      gSpeed: 12345,
      headMot: 27012345,
      hAcc: 850,
      numSV: 17,
      fixType: 3,
      flags: 1,
    },
    seq: 42,
    hex: '007099146bed1e1dabeb6601d20484690811132a',
  },
  {
    name: 'negative lat/lon, speed / hAcc capped, heading 359.99, end of week, seq 255',
    pvt: {
      iTOW: 604799960,
      lat: -346037232,
      lon: -583815591,
      gSpeed: 700000,
      headMot: 35999999,
      hAcc: 40000,
      numSV: 31,
      fixType: 2,
      flags: 0,
    },
    seq: 255,
    hex: 'd8830c2410e45feb59ae33ddffff9f8cff1f02ff',
  },
  {
    name: 'no fix, negative speed and heading',
    pvt: {
      iTOW: 0,
      lat: 0,
      lon: 0,
      gSpeed: -5,
      headMot: -9000000,
      hAcc: 0,
      numSV: 0,
      fixType: 0,
      flags: 0,
    },
    seq: 0,
    hex: '0000000000000000000000000000786900000000',
  },
];

/** Complete UBX-NAV-PVT frame (100 bytes) carrying vector 0, used by the C++ parser test. */
export const NAV_PVT_FRAME_HEX =
  'b56201075c0000709914ea070b18000000371e000000c7cfffff0301ea11abeb66016bed1e1d834c0100c49b0000' +
  '52030000b004000020d1ffff881300009cffffff39300000f92c9c01fa000000084c010078000000000000000000' +
  '0000000000005abb';

export const hexToBytes = (hex: string): Uint8Array =>
  Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));

export const bytesToHex = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
