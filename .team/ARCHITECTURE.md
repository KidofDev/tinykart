# Architecture — Chrono Karting v2

## Stack (versions verified on npm, 2026-11-29)

| Concern | Choice | Version |
|---|---|---|
| Framework | Expo SDK 58, React Native 0.88, React 19.3, New Architecture, React Compiler | expo ~58.1.0 |
| Language | TypeScript strict (+ `noUncheckedIndexedAccess` in packages) | ~6.0.3 (TS 7 not yet supported by typescript-eslint) |
| Navigation | expo-router (typed routes), routes in `app/src/app/` | ~58.0.33 |
| BLE | react-native-ble-plx (config plugin, needs dev client) | ^3.5.1 |
| Phone GPS | expo-location (+ expo-task-manager for background) | ~58.0.23 |
| Storage | expo-sqlite (raw SQL + small repo layer, migrations by `user_version`) | ~58.0.18 |
| Maps | @maplibre/maplibre-react-native, free OSM-based raster/vector style, no API key | ^11.5.1 |
| Charts | @shopify/react-native-skia + Reanimated 4 | 2.14 / 4.7 |
| State | zustand (UI/session stores) | ^5.1 |
| i18n | i18next + react-i18next + expo-localization, FR (default) / EN | 27 / 18 |
| Device | expo-keep-awake, expo-haptics, expo-speech, expo-screen-orientation | SDK 58 |
| Share/IO | expo-file-system, expo-sharing, expo-document-picker, react-native-view-shot | SDK 58 |
| Tests | Jest 30 (+ @swc/jest for packages, jest-expo for app), Maestro for E2E | |
| Lint | ESLint 9 flat (eslint-config-expo in app, typescript-eslint in packages), Prettier 3 | |
| Build | EAS Build (cloud) — `eas build --local` is unsupported on Windows | eas-cli 27 |

Package manager: **npm workspaces** (pnpm not installed; Expo supports npm monorepos with zero config since SDK 52).

## Layout

```
/                      npm workspaces root, Prettier, ESLint (packages), CI scripts
├─ app/                Expo app (@chrono/app)
│  ├─ src/app/         expo-router routes ONLY (thin: compose features)
│  ├─ src/design/      design system: tokens, theme, base components      [design]
│  ├─ src/features/    screens & feature components (live, sessions, …)    [app]
│  ├─ src/data/        SQLite schema, migrations, repositories             [app]
│  ├─ src/services/
│  │   ├─ contracts.ts interfaces between modules                         [lead]
│  │   ├─ ble/         KartBox BLE client (ble-plx)                        [hardware]
│  │   ├─ gps/         phone GPS provider, LocationHub, replay provider    [hardware]
│  │   └─ export/      CSV / GPX / VBO / JSON export & import              [app]
│  ├─ src/i18n/        i18next setup + locales/{fr,en}/<namespace>.json
│  ├─ assets/          icon, splash, fonts, sample traces                  [design / app]
│  └─ .maestro/        E2E flows                                           [qa]
├─ packages/
│  ├─ timing-core/     pure TS timing engine & analysis (no React)        [timing]
│  └─ kartbox-protocol/ BLE frame codec + spec README                     [hardware]
├─ firmware/KartBox_XIAO/  Arduino firmware (Seeed nRF52, Bluefruit)      [hardware]
├─ docs/               privacy, publishing, store listings               [release]
├─ legacy/pwa/         previous PWA, reference only (do not edit)
└─ .team/              lead's coordination files
```

## Data flow (live session)

```
KartBox (BLE 25 Hz) ─┐                         ┌─► TimingEngine.push(fix) ─► events/LiveState ─► live store ─► Live screen
                     ├─► LocationHub ─► GpsFix ┤
Phone GPS (1-10 Hz) ─┘  (auto fallback,        ├─► SessionsRepo.appendFixes (batched every 1 s)
Replay (simulator) ──┘   one session clock)    └─► signal-quality indicator
```

- The timing engine is fed **only** by the LocationHub; the UI never computes timing.
- KartBox times come from **iTOW** (GPS clock), so BLE latency doesn't affect laps.
- The live store throttles React updates to the display refresh (UI reads a ref + Reanimated shared values for the running clock, so the chrono ticks at 60 fps without re-rendering the tree).
- At session end: `summarizeSession` → `SessionsRepo.finish`.

## Track detection

On Live screen entry, the first good fix is passed to `detectTrack(pos, tracks)`; if none within 1.5 km, the user is offered: pick a track, create one on the map, or "drive a lap to create it" (`gateFromHeading` at current position + `buildTrackFromFixes` after one lap).

## Persistence (SQLite)

Tables: `tracks`, `sessions`, `laps`, `fixes` (session_id, idx, t, lat, lon, speed, heading, hacc, alt, sats), `imu`, `karts`, `settings` (key/value JSON). Fixes are written in batched transactions. Migrations by `PRAGMA user_version`.

## Privacy

Offline-first. No network calls except map tiles (and only when the user opens a map). No analytics, no accounts. Location used only while a session runs (background location only during an active session, with a foreground-service notification on Android).
