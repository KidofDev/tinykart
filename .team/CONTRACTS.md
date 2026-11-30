# Contracts

The contracts are **real TypeScript files** that compile today. Code against them; do not
redefine these types elsewhere. To change a contract: edit the file in your branch, add a line
to `.team/DECISIONS.md` starting with `CONTRACT:`, and keep the change backwards compatible
(adding optional fields is fine; renaming/removing requires the lead).

| Contract | File | Implemented by |
|---|---|---|
| Domain types (`GpsFix`, `Track`, `Gate`, `Lap`, `TimingEvent`, `LiveState`, `TracePoint`, `SessionSummary`, `SetupNotes`, `Kart`, `ImuSample`) | `packages/timing-core/src/types.ts` | lead (frozen) |
| Timing engine & analysis API (`createTimingEngine`, geometry, `detectTrack`, `buildTrackFromFixes`, `lapTrace`, `compareTraces`, `consistencyScore`, `bestSectors`, `theoreticalBest`, `sectorLosses`, `gpsAccelerations`, `summarizeSession`, `createItowClock`, `formatLap`, `formatDelta`, `simulateSession`) | `packages/timing-core/src/index.ts` | timing |
| BLE frames & UUIDs (`KARTBOX_UUIDS`, `PositionFrame`, `StatusFrame`, `InfoFrame`, `ImuFrame`, `Command`, codec functions) | `packages/kartbox-protocol/src/index.ts` | hardware |
| App service interfaces (`GpsProvider`, `LocationHub`, `KartBoxClient`, `TracksRepo`, `SessionsRepo`, `KartsRepo`, `SettingsRepo`, `Exporter`, `Importer`) | `app/src/services/contracts.ts` | hardware (GPS/BLE), app (data/export) |
| Design system surface (`Theme`, `ThemeColors`) | `app/src/design/contract.ts` | design |
| i18n namespaces | `app/src/i18n/index.ts` | lead |

## Key semantics

- **Units**: ms, metres, m/s, degrees clockwise from north, G. Display conversion (km/h, bar) in the UI only.
- **Session clock**: `GpsFix.t` is monotonic within a session. KartBox → `createItowClock().toSession(iTOW)`; phone → `location.timestamp`; replay → recorded `t`. When the hub switches source mid-session it keeps continuity (offset so `t` never goes backwards).
- **Crossing**: `segmentIntersection(prev, cur, gateA, gateB)` in local metres; crossing time `t = prev.t + u·(cur.t − prev.t)`. Direction = `side`; a track with `direction: 0` learns it on the first crossing and `getDirection()` exposes it so the app can save it.
- **Sectors**: `splits` = ordered gates; `Lap.sectorMs.length === splits.length + 1`. A missed split ⇒ that sector `null`, lap `valid: false`.
- **Predictive delta**: elapsed time at the current lap distance minus the best lap's time at the same distance (best lap trace interpolated). `predictedMs = bestLap.timeMs + deltaMs`.
- **Theoretical best**: sum of best sector times over valid laps; null until every sector has a value.
- **Consistency**: `100 · (1 − clamp(CV / 0.05))` over valid laps within 107 % of the best (out/in laps excluded).
- **Formatting**: `formatLap(83456) === '1:23.46'`, `formatLap(59999, 3) === '59.999'`, `formatDelta(-1234) === '−1.23'`, `formatDelta(0) === '+0.00'`.

## BLE protocol summary (spec owner: hardware, full spec in `packages/kartbox-protocol/README.md`)

Service `8f1e0001-6b5d-4c2e-9a1f-4b6172744278`, little-endian.

| Char | v | Dir | Size | Payload |
|---|---|---|---|---|
| 0002 position | 0 | notify | 20 | iTOW u32 · lat i32 1e-7° · lon i32 1e-7° · speed u16 cm/s · heading u16 0.01° · hAcc u8 dm · sats u8 · fixType(b0-3)\|fixOK(b4) · seq u8 |
| 0003 command | 0 | write | 2 | `[hz 1..25, gnssMask]` |
| 0003 command | 1 | write | ≥3 | `[0xA1, hz, mask]` setRate · `[0xA2, 0/1, 0]` imu · `[0xA3, 0x44, 0x46]` enter DFU · `[0xA4, 0x52, 0x53]` factory reset |
| 0004 status | 0 | notify 5 s | 4 | pct u8 · charging u8 · mV u16 |
| 0005 info | 1 | read | 10 | protoVer u8 · fw major/minor/patch u8×3 · hwRev u8 · features u8 (b0 imu, b1 dfu, b2 log) · rateHz u8 · mask u8 · reserved u16 |
| 0006 imu | 1 | notify | 16 | iTOW u32 · ax ay az i16 (mG) · gx gy gz i16 (0.1 °/s) — averaged over the GPS epoch, stamped with that epoch's iTOW |
| 0x180F | 0 | std | | Battery level |

## Ownership (who may edit what)

| Path | Owner | Others |
|---|---|---|
| `.team/**`, `*/contracts.ts`, `packages/timing-core/src/types.ts`, `app/src/i18n/index.ts`, root configs | lead | append-only to DECISIONS/IDEAS |
| `app/src/design/**`, `app/assets/images/**`, `app/assets/fonts/**`, i18n ns `common` | design | read-only |
| `packages/timing-core/**` (except types.ts) | timing | read-only |
| `packages/kartbox-protocol/**`, `firmware/**`, `app/src/services/ble/**`, `app/src/services/gps/**`, i18n ns `kartbox` | hardware | read-only |
| `app/src/app/**`, `app/src/features/**`, `app/src/data/**`, `app/src/services/export/**`, `app/src/stores/**`, `app/assets/traces/**`, i18n ns `onboarding live sessions analysis tracks settings share` | app | read-only |
| `app/.maestro/**`, `**/*.test.ts(x)` additions anywhere, `docs/QA.md` | qa | bugs → `.team/BUGS.md` |
| `app.json`/`app.config.ts`, `eas.json`, `.github/**`, `docs/**` (except QA.md), `README.md`, store assets `store/**` | release | |

`app/package.json` / lockfile: anyone may add a dependency with `npx expo install <pkg>` (never `npm i` in app). Note it in DECISIONS.md. The lead resolves lockfile conflicts at merge by re-running `npm install`.

## Mission « improve » — contrats ajoutés (2026-11-30)

| Contrat | Fichier | Implémenté par |
|---|---|---|
| `AuthService`, `AuthState`, `AuthUser`, `AuthError`/`AuthErrorCode`, `PilotProfile` | `app/src/services/contracts.ts` | auth (`app/src/services/auth/`) |
| `SyncService`, `SyncStatus`, `ImportProgress`, `SyncEntity` | `app/src/services/contracts.ts` | auth (`app/src/services/sync/`) |
| `OnboardingState`, `OnboardingStep`, `ONBOARDING_STEPS` | `app/src/services/contracts.ts` | onboarding (`features/onboarding/machine.ts`) |
| `AuthPanelProps` (`context`, `onDone('signedIn' \| 'skipped')`) | `app/src/features/auth/AuthPanel.tsx` | auth |
| API motion : `useMotion`, `motionDurations`, `PressableScale`, `FadeInItem`, `AnimatedNumber`, `Skeleton`, `ToastProvider`/`useToast`/`ToastOptions` | `app/src/design/motion/index.tsx` (exporté par `@/design`) | motion |
| Schéma cloud + RLS + `sync_upsert` + `delete_my_account` | `supabase/migrations/*.sql` | lead (v1), auth (migrations suivantes) |

Accès aux services : `getAuthService()` / `useAuthState()` (`@/services/auth`), `getSyncService()` / `useSyncStatus()` (`@/services/sync`).

### Périmètres « improve »

| Chemin | Propriétaire |
|---|---|
| `app/src/features/{home,sessions,tracks,settings,share,simulator,common,permissions}/**`, routes correspondantes, `app/src/app/(tabs)/**`, i18n `live` (hors Live) `sessions` `analysis` `tracks` `settings` `share` `kartbox` `common` `tips` | ux |
| `app/src/features/onboarding/**`, `app/src/app/onboarding*.tsx`, `app/src/app/onboarding/**`, i18n `onboarding` | onboarding |
| `app/src/features/auth/**`, `app/src/services/{auth,sync}/**`, `app/src/app/account/**`, `app/src/data/**` (migration v2 et hooks de synchro), `supabase/**`, `docs/AUTH_SETUP.md`, `docs/delete-account/**`, i18n `auth` `sync` | auth |
| `app/src/design/**` (dont `motion/`), `app/src/features/live/**`, `app/src/features/charts/**`, `app/src/features/map/**` | motion |
| `app/.maestro/**`, tests ajoutés partout, `.team/PERF.md`, `docs/QA.md`, `supabase/tests/**` | qa |
| `.team/**`, `contracts.ts`, `app/src/i18n/index.ts`, `stores/settings.ts`, `app.json`, `app.config.ts`, `package.json`, docs stores et confidentialité | lead |
