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

/** A KartBox seen by this account (synchronised, DATA_MODEL §2.2). */
export interface Device {
  id: string;
  /** firmware serial, or `ble:` + 16 hex of the SHA-256 of the BLE id (DATA_MODEL A14) */
  serial: string;
  name?: string | null;
  hwRev?: number | null;
  fwVersion?: string | null;
  protocolVersion?: number | null;
  features?: number | null;
  lastSeenAt?: number | null;
  createdAt: number;
}

export interface DevicesRepo {
  list(): Promise<Device[]>;
  upsert(d: Device): Promise<void>;
  remove(id: string): Promise<void>;
}

/** A reusable kart setup (synchronised, DATA_MODEL §2.8). */
export interface SetupPreset {
  id: string;
  name: string;
  kartId?: string | null;
  values: Record<string, unknown>;
  createdAt: number;
}

export interface SetupPresetsRepo {
  list(): Promise<SetupPreset[]>;
  upsert(p: SetupPreset): Promise<void>;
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

// ================================================================ improve: accounts, sync, onboarding
// Added 2026-11-30 (mission "improve"). Owner: lead. Implementations:
//   - AuthService  → `auth` (app/src/features/auth/, app/src/services/auth/)
//   - SyncService  → `auth` (app/src/services/sync/)
//   - Onboarding machine (pure) → `onboarding` (app/src/features/onboarding/machine.ts)
// The account is OPTIONAL: every screen must work with `AuthState.status === 'signedOut'`
// and with `AuthService.configured === false` (no EXPO_PUBLIC_SUPABASE_* in the build).

// ---------------------------------------------------------------- auth
export type AuthProvider = 'email' | 'google' | 'apple';

export interface AuthUser {
  id: string;
  email: string | null;
  emailVerified: boolean;
  providers: AuthProvider[];
  /** epoch ms */
  createdAt: number;
}

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  /** e-mail sign-up done, address not verified yet (no session) */
  | { status: 'pendingVerification'; email: string }
  | { status: 'signedIn'; user: AuthUser };

/** Stable, user-facing error codes: the UI maps them to i18n `auth:errors.<code>` (cause + fix). */
export type AuthErrorCode =
  | 'invalidEmail'
  | 'weakPassword'
  | 'invalidCredentials'
  | 'emailNotConfirmed'
  | 'emailTaken'
  | 'rateLimited'
  | 'network'
  | 'cancelled'
  | 'playServices'
  | 'notConfigured'
  | 'invalidCode'
  | 'linkInvalid'
  | 'reauthRequired'
  | 'unknown';

export class AuthError extends Error {
  constructor(
    public readonly code: AuthErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'AuthError';
  }
}

export interface AuthService {
  /** false when the build has no Supabase URL / publishable key: account UI is hidden, app works offline. */
  readonly configured: boolean;
  getState(): AuthState;
  onChange(cb: (s: AuthState) => void): Unsubscribe;
  /** Returns `needsVerification: true` when the project requires e-mail confirmation. */
  signUpWithEmail(email: string, password: string): Promise<{ needsVerification: boolean }>;
  signInWithEmail(email: string, password: string): Promise<AuthUser>;
  /** Optional passwordless sign-in (deep link back to the app). */
  sendMagicLink(email: string): Promise<void>;
  resendVerification(email: string): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  /**
   * After a recovery deep link (no `nonce`), or from the account screen with
   * `secure_password_change`: call `reauthenticate()` first, then pass the e-mailed code as `nonce`.
   */
  updatePassword(password: string, nonce?: string): Promise<void>;
  /** Sends a 6-digit code to the account e-mail (`supabase.auth.reauthenticate()`). */
  reauthenticate(): Promise<void>;
  /** Native Google sheet → ID token → `signInWithIdToken`. No browser redirect. */
  signInWithGoogle(): Promise<AuthUser>;
  /** iOS only (App Store 4.8). Native sheet → ID token (+ nonce) → `signInWithIdToken`. */
  signInWithApple(): Promise<AuthUser>;
  isAppleAvailable(): Promise<boolean>;
  /**
   * Handles verification / magic-link / recovery deep links (PKCE `code` only: tokens in a link are
   * never accepted). Returns what it did; `confirm` = an account is already signed in and this device
   * did not ask for a link: nothing happened yet, the user must confirm (`confirmPendingLink`).
   */
  handleDeepLink(url: string): Promise<'signedIn' | 'recovery' | 'ignored' | 'confirm'>;
  /** Local sign-out (tokens wiped from SecureStore); local data is kept. */
  signOut(): Promise<void>;
  /** Deletes the account and ALL its cloud data server-side, then signs out. Irreversible. */
  deleteAccount(): Promise<void>;
}

// ---------------------------------------------------------------- pilot profile (local first, synced when signed in)
export type PilotLevel = 'beginner' | 'regular' | 'advanced' | 'competition';
export type KartType = 'rental' | 'twoStroke' | 'fourStroke' | 'electric';

export interface PilotProfile {
  firstName: string;
  level: PilotLevel | null;
  kartType: KartType | null;
  /** free text, e.g. "X30 Senior", "Rotax Max" */
  category: string;
  /** epoch ms, last local edit (LWW) */
  updatedAt: number;
}

// ---------------------------------------------------------------- sync
export type SyncEntity = 'profile' | 'track' | 'session' | 'kart' | 'device' | 'setup_preset';

/** An item the server refused for good (or after 5 attempts): shown, never silently pending. */
export interface SyncFailure {
  entity: SyncEntity;
  id: string;
  /** server error code (`invalid`, `quota_exceeded`, …) or message; null when unknown */
  error: string | null;
}

export interface SyncStatus {
  state: 'disabled' | 'idle' | 'syncing' | 'offline' | 'error';
  /** epoch ms of the last successful round trip */
  lastSyncedAt: number | null;
  /** changes waiting in the offline queue */
  pending: number;
  /** i18n key `sync:errors.*` when state === 'error' */
  error?: string;
  /** items out of retries; non-empty ⇒ state is 'error' (`sync:errors.rejected`) */
  failures?: SyncFailure[];
}

export interface ImportProgress {
  done: number;
  total: number;
  /** what is being uploaded, for the progress animation */
  current?: { entity: SyncEntity; label: string };
}

/**
 * Background, offline-first sync. Conflict rule: last modified wins on the client `updated_at`
 * (epoch ms), ties broken by the server; deletions are tombstones (`deleted_at`) so they win
 * over older edits. Pulls use the server cursor `server_updated_at` (never the client clock).
 * Raw GPS fixes are uploaded once per session, gzip + base64 (`fixes_gz`).
 */
export interface SyncService {
  getStatus(): SyncStatus;
  onStatus(cb: (s: SyncStatus) => void): Unsubscribe;
  /** Called by the repos after each local write (enqueue only, never blocks the UI). */
  markDirty(entity: SyncEntity, id: string, op: 'upsert' | 'delete'): void;
  /** Push the queue then pull remote changes. Safe to call often; coalesced. */
  syncNow(): Promise<void>;
  /** Count of local items never uploaded (offer the import after sign-up). */
  localOnlyCount(): Promise<{ sessions: number; tracks: number }>;
  /** Uploads every local session / track / kart / profile; resumable. */
  importLocal(
    onProgress: (p: ImportProgress) => void,
  ): Promise<{ sessions: number; tracks: number }>;
  /** JSON file (local cache URI) with everything the account holds in the cloud. */
  exportMyData(): Promise<string>;
  /** Starts listening to auth / network / app state. Idempotent. */
  start(): void;
  stop(): void;
}

// ---------------------------------------------------------------- onboarding
export type OnboardingStep =
  'welcome' | 'account' | 'profile' | 'permissions' | 'hardware' | 'track' | 'trial' | 'done';

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  'welcome',
  'account',
  'profile',
  'permissions',
  'hardware',
  'track',
  'trial',
  'done',
];

/**
 * Persisted after every transition (settings key `onboarding.state`) so a killed app resumes at
 * `step`. `mode: 'whatsNew'` = existing user after the update: short "what's new" + account offer.
 */
export interface OnboardingState {
  version: 1;
  mode: 'full' | 'whatsNew';
  step: OnboardingStep;
  completed: OnboardingStep[];
  skipped: OnboardingStep[];
  /** answers kept between steps */
  data: {
    source?: 'kartbox' | 'phone';
    trackId?: string | null;
    trialDone?: boolean;
  };
  startedAt: number;
  finishedAt: number | null;
}
