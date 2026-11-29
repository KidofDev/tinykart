/**
 * Firmware version helpers and the guided update flow (decision: the app reboots the box
 * into its DFU bootloader, the transfer is done with Nordic's "nRF Device Firmware Update"
 * app or by UF2 drag-and-drop over USB — see packages/kartbox-protocol/README.md § 6).
 */
import type { InfoFrame } from '@chrono/kartbox-protocol';

/** Firmware shipped in firmware/KartBox_XIAO (keep in sync with FW_MAJOR/MINOR/PATCH in the .ino). */
export const LATEST_FIRMWARE = { major: 1, minor: 0, patch: 0 } as const;

type Version = { major: number; minor: number; patch: number };

export const formatVersion = (v: Version): string => `${v.major}.${v.minor}.${v.patch}`;

export function compareVersions(a: Version, b: Version): number {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

/** v0 boxes (no info characteristic) are always outdated. */
export function isFirmwareOutdated(info: InfoFrame | null): boolean {
  if (!info) return true;
  return compareVersions(info.firmware, LATEST_FIRMWARE) < 0;
}

export type FirmwareUpdatePath = 'upToDate' | 'ota' | 'usb';

export interface FirmwareUpdateInfo {
  current: string | null;
  latest: string;
  path: FirmwareUpdatePath;
  /** i18n keys (namespace `kartbox`) of the steps to show, in order */
  steps: string[];
}

/**
 * What the update screen should show for the connected box:
 * - 'ota': box has DFU → button "enter update mode" (client.enterDfu()) then nRF DFU app;
 * - 'usb': legacy / no DFU → USB procedure (UF2 or Arduino IDE).
 */
export function firmwareUpdateInfo(info: InfoFrame | null): FirmwareUpdateInfo {
  const latest = formatVersion(LATEST_FIRMWARE);
  const current = info ? formatVersion(info.firmware) : null;
  if (!isFirmwareOutdated(info)) return { current, latest, path: 'upToDate', steps: [] };
  if (info?.features.dfu) {
    return {
      current,
      latest,
      path: 'ota',
      steps: ['dfu.ota.step1', 'dfu.ota.step2', 'dfu.ota.step3', 'dfu.ota.step4'],
    };
  }
  return {
    current,
    latest,
    path: 'usb',
    steps: ['dfu.usb.step1', 'dfu.usb.step2', 'dfu.usb.step3'],
  };
}
