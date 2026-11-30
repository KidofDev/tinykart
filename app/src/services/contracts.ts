/**
 * CONTRACT — interfaces between app modules. Owned by the lead.
 * Implementations:
 *   - GpsProvider / LocationHub / KartBoxClient → `hardware` (app/src/services/{ble,gps}/)
 *   - Repositories (SQLite)                     → `app`      (app/src/data/)
 *   - Exporters / importers                     → `app`      (app/src/services/export/)
 * UI code must depend on these interfaces, never on react-native-ble-plx or expo-sqlite directly.
 */
import type {
  GpsFix,
  GpsSourceKind,
  ImuSample,
  Kart,
  Lap,
  SessionSummary,
  SetupNotes,
  Track,
} from '@chrono/timing-core';
import type { InfoFrame, StatusFrame } from '@chrono/kartbox-protocol';

export type Unsubscribe = () => void;

// ---------------------------------------------------------------- GPS
export type SignalQuality = 'none' | 'poor' | 'fair' | 'good';

export interface GpsSourceStatus {
  kind: GpsSourceKind;
  state: 'idle' | 'starting' | 'active' | 'lost' | 'error';
  /** measured over the last 2 s */
  rateHz: number;
  quality: SignalQuality;
  hAcc: number | null;
  sats: number | null;
  /** frames lost (KartBox seq counter) since start */
  lostFrames: number;
  error?: string;
}

/** Options given to a source when a session starts. */
export interface GpsStartOptions {
  /**
   * Keep timing with the screen locked / app in the background (user setting
   * `backgroundTracking`). Default false: foreground only — no background location
   * updates and no Android foreground service.
   */
  background?: boolean;
}

/** One concrete source (KartBox BLE, phone GPS, replay file). */
export interface GpsProvider {
  readonly kind: GpsSourceKind;
  start(opts?: GpsStartOptions): Promise<void>;
  stop(): Promise<void>;
  onFix(cb: (fix: GpsFix) => void): Unsubscribe;
  onImu?(cb: (s: ImuSample) => void): Unsubscribe;
  onStatus(cb: (s: GpsSourceStatus) => void): Unsubscribe;
}

/**
 * Picks the best available source: KartBox when connected and delivering fixes,
 * automatic fallback to the phone GPS after `fallbackAfterMs` (default 2000) without
 * KartBox fixes, and back to KartBox as soon as it delivers again.
 * Fixes from both sources are put on one monotonic session clock.
 */
export interface LocationHub {
  start(
    opts?: { preferred?: GpsSourceKind; replay?: ReplaySource } & GpsStartOptions,
  ): Promise<void>;
  stop(): Promise<void>;
  onFix(cb: (fix: GpsFix) => void): Unsubscribe;
  onImu(cb: (s: ImuSample) => void): Unsubscribe;
  onStatus(cb: (s: GpsSourceStatus) => void): Unsubscribe;
  getStatus(): GpsSourceStatus;
}

export interface ReplaySource {
  fixes: readonly GpsFix[];
  /** 1 = real time, 4 = 4× faster */
  speed: number;
  loop?: boolean;
}

// ---------------------------------------------------------------- KartBox
export interface DiscoveredBox {
  id: string;
  name: string;
  rssi: number | null;
}

export interface KartBoxClient {
  /** Requests BLE permissions if needed. Resolves false if refused / Bluetooth off. */
  ensureReady(): Promise<boolean>;
  scan(onFound: (b: DiscoveredBox) => void, timeoutMs?: number): Unsubscribe;
  connect(id: string): Promise<InfoFrame | null>; // null for v0 boxes
  disconnect(): Promise<void>;
  isConnected(): boolean;
  /** Remembered box (auto-reconnect at app start). */
  getPairedId(): Promise<string | null>;
  forget(): Promise<void>;
  setRate(hz: number, gnssMask: number): Promise<void>;
  setImu(enabled: boolean): Promise<void>;
  onStatus(cb: (s: StatusFrame) => void): Unsubscribe;
  onConnection(cb: (connected: boolean) => void): Unsubscribe;
  /** Firmware update; rejects with Error('unsupported') when the box has no DFU. */
  updateFirmware?(zipUri: string, onProgress: (pct: number) => void): Promise<void>;
  /** Provider usable by the LocationHub. */
  asGpsProvider(): GpsProvider;
}

// ---------------------------------------------------------------- data
export interface StoredSession extends SessionSummary {
  laps: Lap[];
}

export interface TracksRepo {
  list(): Promise<Track[]>;
  get(id: string): Promise<Track | null>;
  upsert(track: Track): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface SessionsRepo {
  /** Newest first. */
  list(opts?: { trackId?: string; limit?: number; offset?: number }): Promise<SessionSummary[]>;
  get(id: string): Promise<StoredSession | null>;
  /** Creates the session row; fixes are appended while driving. */
  create(s: SessionSummary): Promise<void>;
  appendFixes(sessionId: string, fixes: readonly GpsFix[]): Promise<void>;
  appendImu(sessionId: string, samples: readonly ImuSample[]): Promise<void>;
  getFixes(sessionId: string): Promise<GpsFix[]>;
  getImu(sessionId: string): Promise<ImuSample[]>;
  finish(sessionId: string, laps: readonly Lap[], summary: SessionSummary): Promise<void>;
  updateSetup(sessionId: string, setup: SetupNotes): Promise<void>;
  rename(sessionId: string, name: string): Promise<void>;
  remove(id: string): Promise<void>;
  /** Personal records: best lap per track. */
  records(): Promise<
    { trackId: string; sessionId: string; lapN: number; timeMs: number; at: number }[]
  >;
}

export interface KartsRepo {
  list(): Promise<Kart[]>;
  upsert(k: Kart): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface SettingsRepo {
  get<T>(key: string, fallback: T): Promise<T>;
  set<T>(key: string, value: T): Promise<void>;
}

// ---------------------------------------------------------------- export / import
export type ExportFormat = 'csv' | 'gpx' | 'vbo' | 'json';

export interface Exporter {
  /** Writes a file in the cache dir and returns its URI (shared with expo-sharing). */
  exportSession(sessionId: string, format: ExportFormat): Promise<string>;
}

export interface Importer {
  /** Accepts the app's own JSON, GPX, CSV (own format) and VBO. Returns the new session id. */
  importFile(uri: string): Promise<string>;
}
