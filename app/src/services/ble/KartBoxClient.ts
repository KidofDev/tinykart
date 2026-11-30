/**
 * KartBox BLE client (contract: KartBoxClient in ../contracts.ts).
 * Pure logic over a BleAdapter: permissions, scan filtered by service UUID, connection
 * (MTU 247, high priority on Android), v0/v1 detection, subscriptions, automatic
 * reconnection to the remembered box, battery state, commands.
 *
 * Errors are thrown as `Error(code)` with `code` in KartBoxErrorCode; the UI maps them to
 * i18n keys `kartbox:errors.<code>`.
 */
import {
  KARTBOX_UUIDS,
  decodeImu,
  decodeInfo,
  decodePosition,
  decodeStatus,
  encodeCommand,
  type Command,
  type ImuFrame,
  type InfoFrame,
  type PositionFrame,
  type StatusFrame,
} from '@chrono/kartbox-protocol';

import type { DiscoveredBox, GpsProvider, KartBoxClient, Unsubscribe } from '../contracts';
import { createKartBoxGpsProvider } from '../gps/KartBoxGpsProvider';
import { createEmitter, realTimers, type Timers } from '../gps/util';
import type { BleAdapter, BluetoothState, KeyValueStore } from './adapter';

export type KartBoxState =
  'idle' | 'scanning' | 'connecting' | 'connected' | 'reconnecting' | 'dfu';

export type KartBoxErrorCode =
  | 'permissionDenied'
  | 'bluetoothOff'
  | 'bluetoothUnsupported'
  | 'notConnected'
  | 'connectFailed'
  | 'notKartBox'
  | 'unsupported'
  | 'commandFailed'
  | 'scanFailed';

export interface KartBoxSnapshot {
  state: KartBoxState;
  bluetooth: BluetoothState;
  deviceId: string | null;
  name: string | null;
  /** null until connected; 0 for legacy boxes without the info characteristic */
  protocolVersion: number | null;
  info: InfoFrame | null;
  status: StatusFrame | null;
  /** ≤ 15 % and not charging (hysteresis: cleared above 25 % or when charging) */
  lowBattery: boolean;
  /** consecutive failed automatic reconnection attempts */
  reconnectAttempt: number;
  error: KartBoxErrorCode | null;
}

export interface KartBoxClientOptions {
  adapter: BleAdapter;
  store: KeyValueStore;
  timers?: Timers;
  connectTimeoutMs?: number;
  /** Automatic reconnection back-off: first delay, doubled up to `reconnectMaxMs`. */
  reconnectInitialMs?: number;
  reconnectMaxMs?: number;
  /** Max wait for the adapter to leave the 'unknown' state (iOS start-up). */
  stateWaitMs?: number;
}

export const PAIRED_ID_KEY = 'kartbox.pairedId';
export const PAIRED_NAME_KEY = 'kartbox.pairedName';
export const REQUESTED_MTU = 247;
const LOW_BATTERY_PCT = 15;
const LOW_BATTERY_CLEAR_PCT = 25;

const fail = (code: KartBoxErrorCode): Error => new Error(code);
const svc = KARTBOX_UUIDS.service;

export class KartBoxClientImpl implements KartBoxClient {
  private readonly adapter: BleAdapter;
  private readonly store: KeyValueStore;
  private readonly timers: Timers;
  private readonly connectTimeoutMs: number;
  private readonly reconnectInitialMs: number;
  private readonly reconnectMaxMs: number;
  private readonly stateWaitMs: number;

  private snap: KartBoxSnapshot = {
    state: 'idle',
    bluetooth: 'unknown',
    deviceId: null,
    name: null,
    protocolVersion: null,
    info: null,
    status: null,
    lowBattery: false,
    reconnectAttempt: 0,
    error: null,
  };
  private connected = false;
  /** true while the user wants to stay connected (drives auto-reconnect) */
  private wanted = false;
  private linkSubs: Unsubscribe[] = [];
  private reconnectTimer: unknown = null;
  private scanStop: (() => void) | null = null;
  private provider: GpsProvider | null = null;

  private readonly snapshotE = createEmitter<KartBoxSnapshot>();
  private readonly connectionE = createEmitter<boolean>();
  private readonly statusE = createEmitter<StatusFrame>();
  private readonly positionE = createEmitter<PositionFrame>();
  private readonly imuE = createEmitter<ImuFrame>();

  constructor(opts: KartBoxClientOptions) {
    this.adapter = opts.adapter;
    this.store = opts.store;
    this.timers = opts.timers ?? realTimers;
    this.connectTimeoutMs = opts.connectTimeoutMs ?? 10000;
    this.reconnectInitialMs = opts.reconnectInitialMs ?? 1000;
    this.reconnectMaxMs = opts.reconnectMaxMs ?? 10000;
    this.stateWaitMs = opts.stateWaitMs ?? 2000;
  }

  // ------------------------------------------------------------ observable snapshot
  getSnapshot = (): KartBoxSnapshot => this.snap;
  subscribe = (cb: (s: KartBoxSnapshot) => void): Unsubscribe => this.snapshotE.on(cb);

  private patch(p: Partial<KartBoxSnapshot>) {
    this.snap = { ...this.snap, ...p };
    this.snapshotE.emit(this.snap);
  }

  // ------------------------------------------------------------ readiness
  /**
   * Permissions + Bluetooth state. `{ request: false }` only checks (never shows a system
   * prompt): use it at app start-up; prompt only from the KartBox screen.
   */
  async ensureReady(opts: { request?: boolean } = {}): Promise<boolean> {
    let granted = false;
    try {
      granted =
        opts.request === false
          ? await this.adapter.hasPermissions()
          : await this.adapter.requestPermissions();
    } catch {
      granted = false;
    }
    if (!granted) {
      this.patch({ error: 'permissionDenied', bluetooth: 'unauthorized' });
      return false;
    }
    let state = await this.adapter.state();
    if (state === 'unknown') state = await this.waitForState();
    this.patch({ bluetooth: state });
    if (state === 'on') {
      if (
        this.snap.error === 'permissionDenied' ||
        this.snap.error === 'bluetoothOff' ||
        this.snap.error === 'bluetoothUnsupported'
      ) {
        this.patch({ error: null });
      }
      return true;
    }
    this.patch({
      error:
        state === 'unauthorized'
          ? 'permissionDenied'
          : state === 'unsupported'
            ? 'bluetoothUnsupported'
            : 'bluetoothOff',
    });
    return false;
  }

  private waitForState(): Promise<BluetoothState> {
    return new Promise((resolve) => {
      let done = false;
      let unsub: Unsubscribe = () => undefined;
      const finish = (s: BluetoothState) => {
        if (done) return;
        done = true;
        this.timers.clearTimeout(timer);
        unsub();
        resolve(s);
      };
      const timer = this.timers.setTimeout(() => finish('unknown'), this.stateWaitMs);
      unsub = this.adapter.onStateChange((s) => {
        if (s !== 'unknown') finish(s);
      });
    });
  }

  // ------------------------------------------------------------ scan
  scan(onFound: (b: DiscoveredBox) => void, timeoutMs = 15000): Unsubscribe {
    this.stopScan();
    if (!this.connected) this.patch({ state: 'scanning', error: null });
    let active = true;
    const timer = this.timers.setTimeout(() => stop(), timeoutMs);
    const stop = () => {
      if (!active) return;
      active = false;
      this.timers.clearTimeout(timer);
      this.adapter.stopScan();
      if (this.scanStop === stop) this.scanStop = null;
      if (this.snap.state === 'scanning') this.patch({ state: 'idle' });
    };
    this.scanStop = stop;
    this.adapter.startScan(
      [svc],
      (d) => {
        if (!active) return;
        onFound({ id: d.id, name: d.name ?? 'KartBox', rssi: d.rssi });
      },
      () => {
        if (!active) return;
        this.patch({ error: 'scanFailed' });
        stop();
      },
    );
    return stop;
  }

  private stopScan() {
    this.scanStop?.();
  }

  // ------------------------------------------------------------ connection
  async connect(id: string): Promise<InfoFrame | null> {
    this.stopScan();
    this.cancelReconnect();
    if (this.snap.deviceId && this.snap.deviceId !== id && this.connected) await this.disconnect();
    this.wanted = true;
    this.patch({ state: 'connecting', deviceId: id, error: null, reconnectAttempt: 0 });
    try {
      const info = await this.attach(id);
      await this.store.set(PAIRED_ID_KEY, id);
      if (this.snap.name) await this.store.set(PAIRED_NAME_KEY, this.snap.name);
      return info;
    } catch (e) {
      this.wanted = false;
      const code = (e instanceof Error ? e.message : '') as KartBoxErrorCode;
      this.patch({
        state: 'idle',
        error: code === 'notKartBox' ? 'notKartBox' : 'connectFailed',
      });
      throw fail(code === 'notKartBox' ? 'notKartBox' : 'connectFailed');
    }
  }

  /**
   * Reconnects to the remembered box (call at app start / when Bluetooth turns on).
   * Resolves true when connected; on failure keeps retrying in the background.
   */
  async autoConnect(): Promise<boolean> {
    const id = await this.getPairedId();
    if (!id || this.connected) return this.connected;
    const name = await this.store.get(PAIRED_NAME_KEY);
    this.wanted = true;
    this.patch({ deviceId: id, name, state: 'reconnecting', error: null });
    try {
      await this.attach(id);
      return true;
    } catch {
      this.scheduleReconnect(id);
      return false;
    }
  }

  /** Connect, discover, detect version, subscribe. Throws on failure (link closed). */
  private async attach(id: string): Promise<InfoFrame | null> {
    this.teardownLink();
    let linkUp = false;
    try {
      const { name } = await this.adapter.connect(id, {
        mtu: REQUESTED_MTU,
        timeoutMs: this.connectTimeoutMs,
      });
      linkUp = true;
      await this.adapter.requestHighPriority(id);
      const chars = await this.adapter.discover(id, svc);
      if (!chars.includes(KARTBOX_UUIDS.position)) throw fail('notKartBox');

      let info: InfoFrame | null = null;
      if (chars.includes(KARTBOX_UUIDS.info)) {
        info = decodeInfo(await this.adapter.read(id, svc, KARTBOX_UUIDS.info));
      }
      const protocolVersion = info ? Math.max(1, info.protocolVersion) : 0;

      const subs: Unsubscribe[] = [];
      const ignore = () => undefined; // link errors are handled by onDisconnected
      subs.push(
        this.adapter.onDisconnected(id, (err) => this.handleDisconnect(id, err)),
        this.adapter.monitor(
          id,
          svc,
          KARTBOX_UUIDS.position,
          (d) => {
            const f = decodePosition(d);
            if (f) this.positionE.emit(f);
          },
          ignore,
        ),
      );
      if (chars.includes(KARTBOX_UUIDS.status)) {
        subs.push(
          this.adapter.monitor(id, svc, KARTBOX_UUIDS.status, (d) => this.onStatusBytes(d), ignore),
        );
      }
      if (info?.features.imu && chars.includes(KARTBOX_UUIDS.imu)) {
        subs.push(
          this.adapter.monitor(
            id,
            svc,
            KARTBOX_UUIDS.imu,
            (d) => {
              const f = decodeImu(d);
              if (f) this.imuE.emit(f);
            },
            ignore,
          ),
        );
      }
      if (info) {
        subs.push(
          this.adapter.monitor(
            id,
            svc,
            KARTBOX_UUIDS.info,
            (d) => {
              const i = decodeInfo(d);
              if (i) this.patch({ info: i });
            },
            ignore,
          ),
        );
      }
      this.linkSubs = subs;

      this.connected = true;
      this.patch({
        state: 'connected',
        deviceId: id,
        name: name ?? this.snap.name ?? 'KartBox',
        protocolVersion,
        info,
        reconnectAttempt: 0,
        error: null,
      });
      this.connectionE.emit(true);

      if (chars.includes(KARTBOX_UUIDS.status)) {
        try {
          this.onStatusBytes(await this.adapter.read(id, svc, KARTBOX_UUIDS.status));
        } catch {
          // the 5 s notification will come anyway
        }
      }
      return info;
    } catch (e) {
      this.teardownLink();
      if (linkUp) await this.adapter.disconnect(id);
      throw e;
    }
  }

  private onStatusBytes(d: Uint8Array) {
    const s = decodeStatus(d);
    if (!s) return;
    let low = this.snap.lowBattery;
    if (s.charging || s.batteryPct > LOW_BATTERY_CLEAR_PCT) low = false;
    else if (s.batteryPct <= LOW_BATTERY_PCT) low = true;
    this.patch({ status: s, lowBattery: low });
    this.statusE.emit(s);
  }

  private handleDisconnect(id: string, _err: Error | null) {
    if (this.snap.deviceId !== id) return;
    const was = this.connected;
    this.teardownLink();
    this.connected = false;
    if (was) this.connectionE.emit(false);
    if (this.snap.state === 'dfu') return;
    if (this.wanted) {
      this.patch({ state: 'reconnecting' });
      this.scheduleReconnect(id);
    } else {
      this.patch({ state: 'idle' });
    }
  }

  private scheduleReconnect(id: string) {
    this.cancelReconnect();
    const attempt = this.snap.reconnectAttempt;
    const delay = Math.min(this.reconnectInitialMs * 2 ** attempt, this.reconnectMaxMs);
    this.reconnectTimer = this.timers.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.wanted || this.connected) return;
      this.attach(id).catch(() => {
        if (!this.wanted) return;
        this.patch({ reconnectAttempt: this.snap.reconnectAttempt + 1, state: 'reconnecting' });
        this.scheduleReconnect(id);
      });
    }, delay);
  }

  private cancelReconnect() {
    if (this.reconnectTimer !== null) {
      this.timers.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private teardownLink() {
    const subs = this.linkSubs;
    this.linkSubs = [];
    for (const u of subs) u();
  }

  async disconnect(): Promise<void> {
    this.wanted = false;
    this.cancelReconnect();
    const id = this.snap.deviceId;
    const was = this.connected;
    this.teardownLink();
    this.connected = false;
    if (id && was) await this.adapter.disconnect(id);
    if (was) this.connectionE.emit(false);
    this.patch({ state: 'idle', reconnectAttempt: 0 });
  }

  isConnected(): boolean {
    return this.connected;
  }

  getPairedId(): Promise<string | null> {
    return this.store.get(PAIRED_ID_KEY);
  }

  async forget(): Promise<void> {
    await this.disconnect();
    await this.store.remove(PAIRED_ID_KEY);
    await this.store.remove(PAIRED_NAME_KEY);
    this.patch({
      deviceId: null,
      name: null,
      info: null,
      status: null,
      protocolVersion: null,
      lowBattery: false,
      error: null,
    });
  }

  // ------------------------------------------------------------ commands
  private async send(cmd: Command): Promise<void> {
    const id = this.snap.deviceId;
    if (!this.connected || !id) throw fail('notConnected');
    const version = this.snap.protocolVersion ?? 0;
    let bytes: Uint8Array;
    try {
      bytes = encodeCommand(cmd, version);
    } catch {
      throw fail('unsupported');
    }
    try {
      await this.adapter.write(id, svc, KARTBOX_UUIDS.command, bytes, true);
    } catch {
      throw fail('commandFailed');
    }
  }

  private async refreshInfo() {
    const id = this.snap.deviceId;
    if (!id || !this.connected || !this.snap.info) return;
    try {
      const i = decodeInfo(await this.adapter.read(id, svc, KARTBOX_UUIDS.info));
      if (i) this.patch({ info: i });
    } catch {
      // the info notification will update it
    }
  }

  async setRate(hz: number, gnssMask: number): Promise<void> {
    await this.send({ type: 'setRate', hz, gnssMask });
    await this.refreshInfo();
  }

  async setImu(enabled: boolean): Promise<void> {
    if ((this.snap.protocolVersion ?? 0) < 1 || !this.snap.info?.features.imu) {
      throw fail('unsupported');
    }
    await this.send({ type: 'imu', enabled });
    await this.refreshInfo();
  }

  /**
   * Reboots the box into its OTA bootloader (advertises as "AdaDFU"); the update itself is
   * done with Nordic's "nRF Device Firmware Update" app (see README). Auto-reconnect is
   * suspended until the next connect()/autoConnect().
   */
  async enterDfu(): Promise<void> {
    if (!this.snap.info?.features.dfu) throw fail('unsupported');
    this.wanted = false;
    this.cancelReconnect();
    await this.send({ type: 'enterDfu' });
    this.patch({ state: 'dfu' });
  }

  async factoryReset(): Promise<void> {
    if ((this.snap.protocolVersion ?? 0) < 1) throw fail('unsupported');
    await this.send({ type: 'factoryReset' });
    await this.refreshInfo();
  }

  // ------------------------------------------------------------ events
  onStatus(cb: (s: StatusFrame) => void): Unsubscribe {
    return this.statusE.on(cb);
  }
  onConnection(cb: (connected: boolean) => void): Unsubscribe {
    return this.connectionE.on(cb);
  }
  onPosition(cb: (f: PositionFrame) => void): Unsubscribe {
    return this.positionE.on(cb);
  }
  onImuFrame(cb: (f: ImuFrame) => void): Unsubscribe {
    return this.imuE.on(cb);
  }

  asGpsProvider(): GpsProvider {
    if (!this.provider) this.provider = createKartBoxGpsProvider(this, { timers: this.timers });
    return this.provider;
  }
}

export function createKartBoxClient(opts: KartBoxClientOptions): KartBoxClientImpl {
  return new KartBoxClientImpl(opts);
}
