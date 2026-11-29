# @chrono/timing-core

The timing engine and analysis code of Chrono Karting, in plain TypeScript. It has no React, React Native or Node-only dependency, so it runs as is in Hermes, Node and Jest.

Units everywhere: ms, metres, m/s, degrees clockwise from true north, G (9.80665 m/s²). The types live in `src/types.ts` (a lead-owned contract). `src/index.ts` only re-exports.

## API

| Module | Exports | Role |
|---|---|---|
| `engine.ts` | `createTimingEngine(opts?)` | Stateful live engine: `setTrack`, `reset`, `push(fix) → TimingEvent[]`, `getState()`, `getLaps()`, `getFixes()`, `getDirection()`, `setReferenceLap(ref, mode?)` (plus `debugStats()` for tests) |
| `geometry.ts` | `makeProjection`, `segmentIntersection`, `distanceM`, `bearingDeg`, `gateFromHeading` | Local projection and lines |
| `tracks.ts` | `detectTrack`, `buildTrackFromFixes` | Picks the nearest circuit, or builds one from a driven lap |
| `analysis.ts` | `lapTrace`, `compareTraces`, `consistencyScore`, `bestSectors`, `theoreticalBest`, `sectorLosses`, `gpsAccelerations`, `summarizeSession` | Post-session analysis |
| `clock.ts` | `createItowClock` | u-blox iTOW → monotonic session clock, handles the GPS week rollover |
| `format.ts` | `formatLap`, `formatDelta` | Display formatting (`1:23.46`, `−1.23`, `+0.00`, `–` when there is no value) |
| `simulate.ts` | `simulateSession`, `simulateSessionDetailed`, `createDemoTrack` | Deterministic simulated sessions (for tests, fixtures and the in-app simulator) |

```ts
import { createTimingEngine, createDemoTrack, simulateSession, formatLap } from '@chrono/timing-core';

const track = createDemoTrack();
const engine = createTimingEngine(); // { minLapMs: 15000, maxHAccM: 25 }
engine.setTrack(track);
for (const fix of simulateSession({ track, laps: 3, hz: 25, lapTimeMs: 47000 })) {
  for (const ev of engine.push(fix)) if (ev.type === 'lap') console.log(formatLap(ev.lap.timeMs));
}
const { deltaMs, predictedMs, theoreticalBestMs } = engine.getState();
```

## Algorithms

### Live engine (`push`)
1. **Validation.** A fix is dropped if:
   - `t`, `lat` or `lon` is not finite, or the coordinates are out of range;
   - `t` does not increase (duplicates, out-of-order packets);
   - `hAcc > maxHAccM`;
   - `fixType` is 0 (no fix) or 5 (time only).
2. **Position jumps.** A fix is dropped if it moved further from the previous one than is physically possible: 90 m/s × dt + 3·(hAcc₁ + hAcc₂) + 5 m. If the jump lasts more than 3 fixes, the engine re-anchors on the new position (for example after a datum change or a cold start).
3. **Kalman smoothing with velocity (per axis).** The prediction uses the mean Doppler velocity of the two fixes. The process noise grows with the step length and the heading change. The measurement noise is `hAcc²`. If the innovation is larger than 4σ, the filter restarts on the measurement. When the speed, heading or `hAcc` is missing, the fix is used as is.
4. **Line crossings.** These run in a local equirectangular projection centred on the start line (error well under 1 mm per metre at circuit scale).
   - The engine intersects the smoothed segment `prev → cur` with the start gate and with the expected split gates, in order.
   - User gates get 8 m extra at each end (`gateMarginM`). Heading gates (30 m) get none.
   - The crossing fraction is refined on a **cubic Hermite curve** built from the two Doppler velocities. This recovers the true crossing even when the kart accelerates between two 1 Hz fixes. The crossing time is `t = prev.t + τ·(cur.t − prev.t)`, which is the PWA's linear interpolation when no velocity is known.
5. **Rules at the start line:**
   - **Direction:** the sign of the cross product must match `track.direction`. When the direction is 0, it is learnt on the first crossing.
   - **Hysteresis:** no new crossing within `minLapMs` of the previous one. This absorbs GPS noise near the line, and it also means laps shorter than `minLapMs` are never created.
   - **Splits:** each split must be crossed in driving order, in either direction. A missed split gives `sectorMs[k] = null` and `valid: false`.
6. **Distance.** The distance integrates the mean Doppler speed × dt, or the chord length when there is no speed. It is cut at the crossing fraction, so the next lap starts with the remainder.
7. **Gaps.** A gap longer than 2 s between accepted fixes marks the lap in progress `valid: false`.
8. **Predictive delta.** The engine keeps the trace of the lap in progress (x, y, distance, time; one point per 0.5 m, at most 20,000 points). When a lap becomes the best lap, its trace becomes the reference.
   - On each fix, it projects the position onto the reference polyline near a moving cursor, so the cost per fix stays roughly constant. Comparing at the same place makes a different racing line count as the same position.
   - It falls back to comparing at equal distance when the kart is more than 25 m off the reference line.
   - `deltaMs` is the elapsed time minus the reference time at that point, and `predictedMs = best + delta`.
   - `deltaTrend` is the sign of the least-squares slope of the delta over the last 1.1 s, with a dead band of ±0.02 ms/ms.
   - **External reference lap** (personal record, ghost lap from another session): `setReferenceLap({ fixes, lap }, mode?)`, where `fixes` is that session's fix array and `lap` one of its laps. Its fixes between `lap.startT` and `lap.endT` go through the same Kalman smoothing (warmed up 3 s before the start) and become a trace with times relative to `lap.startT`, so the other session's clock does not matter. The trace is rebuilt when the projection changes (new track).
     - `mode`: `'best-of-both'` (default) uses the reference until the session best lap is strictly faster, then the session best; `'reference'` always uses it; `'session-best'` ignores it. `setReferenceLap(null)` removes it.
     - `LiveState.deltaReference` says what the delta compares against (`'session'`, `'reference'`, or null when there is no delta), and `predictedMs` uses that lap's time.
     - The reference is kept by `reset()` and dropped by `setTrack()` with another track id. It can be set mid-lap: the search restarts at the current distance.
     - Fixes that do not cover the whole lap make the reference unusable (ignored, delta as without it).
9. **Missing speed.** It is derived from consecutive positions.

Memory is bounded: three traces at most (lap in progress, session best, external reference), a ~1 s trend window, and no structure that grows quadratically. `getFixes()` keeps the accepted fixes because `Lap.fixRange` indexes into them.

### Tracks
- `detectTrack`: the nearest track whose start line or outline point is within `radiusM` (default 1500 m).
- `buildTrackFromFixes`:
  - **Start gate:** ±15 m, perpendicular to the course at `startIdx`. The course is the Doppler heading at ≥ 2 m/s, otherwise the bearing to the first fix 5 m away. The direction is +1.
  - **End of the lap:** the next crossing of that gate after 100 m.
  - **Splits:** at equal fractions of the distance (2 by default, so 3 sectors), each perpendicular to the local course.
  - **Outline:** about one point every 5 m.

### Analysis
- `lapTrace`: resamples every `stepM` metres (default 2) from the start crossing to the finish crossing, interpolating time, speed and position.
  - G forces come from the IMU when its samples cover the lap: x forward gives `lonG = ax`, y right gives `latG = ay`.
  - Otherwise they come from `gpsAccelerations`: `lonG = dv/dt`, `latG = v·ω` (ω is the heading rate; positive means turning right), using central differences and a ±250 ms moving average.
- `compareTraces`: the delta at each point of the reference. The compared lap's distance is scaled to the reference length.
- `consistencyScore`: `100·(1 − clamp(CV/0.05))` over valid laps within 107 % of the best, or null when there are fewer than 2 such laps. Because a 7 % window caps the CV at about 0.035, the score in practice stays above about 30.
- `sectorLosses` (coach mode): for each sector, the average loss against the best sector over the same representative laps, worst first.
- `summarizeSession`: lap count, best lap, theoretical best and consistency.

### iTOW clock
The first iTOW maps to 0.
- A drop of more than half a week is a week rollover, so 604,800,000 ms is added.
- A late packet from before the rollover keeps its place on the clock.
- An older iTOW gives its own (earlier) value and never moves the clock backwards.

Lap times are therefore pure differences of GPS time: BLE latency never enters the measurement.

### Simulator
- **Path:** a closed Catmull-Rom curve through `track.outline`, or an oval through the start line when there is no outline. It is resampled every 1 m and starts exactly on the start line.
- **Speed profile:** limited by grip in corners (1.5 G lateral), acceleration (3.5 m/s²), braking (9 m/s²) and 4–32 m/s, then scaled to `lapTimeMs`.
- **Motion:** constant acceleration between path points, so the true crossing times are exact (`simulateSessionDetailed` returns them).
- **Noise:** Gaussian noise `noiseM` on position, and proportionally on speed and heading.
- **`lapJitterMs`:** varies each lap time, mostly in mid-lap.
- **PRNG:** mulberry32, seeded, so a given seed always gives the same session.

## Measured accuracy

The demo circuit is ~1 km with 3 sectors and 6 laps of ~48 s with lap-to-lap variation, over 10 seeds (60 laps per row). The error is |measured lap time − true lap time|. Tests: `test/engine.test.ts`.

| Rate | GPS noise σ | Laps | Mean (ms) | RMS (ms) | Max (ms) | Required by tests |
|---|---|---|---|---|---|---|
| 25 Hz | 0 | 60 | 0.00 | 0.00 | 0.00 | < 1 ms |
| 10 Hz | 0 | 60 | 0.00 | 0.00 | 0.00 | |
| 1 Hz | 0 | 60 | 0.00 | 0.00 | 0.01 | < 1 ms |
| 25 Hz | 0.5 m | 60 | 3.5 | 4.3 | 9.1 | |
| 25 Hz | 0.7 m | 60 | 4.1 | 5.1 | 12.3 | < 50 ms |
| 10 Hz | 0.7 m | 60 | 6.0 | 7.3 | 16.0 | |
| 5 Hz | 1.0 m | 60 | 8.2 | 9.9 | 22.9 | |
| 1 Hz | 1.5 m | 60 | 30.7 | 39.8 | 123.6 | < 250 ms |
| 1 Hz | 3.0 m | 60 | 45.4 | 61.1 | 204.7 | |

Live delta against an external reference lap (`test/reference.test.ts`, 25 Hz): replaying the reference lap itself on a shifted clock gives |delta| < 10 ms; another session with σ 0.5 m on both laps stays within ~21 ms (test bound 50 ms), the same as against the session best.

Sector times without noise are within < 1 ms at both 25 Hz and 1 Hz.

Performance: 30 min at 25 Hz (45,000 fixes) takes about 0.2 s in Node 26 on a PC. The test requires < 1 s.

The simulator's noise is white. Real GNSS error is correlated over several seconds, which mostly shifts both line crossings by the same amount and therefore cancels in a lap time, so these figures are a fair guide but not a guarantee.

## Fixtures

`fixtures/demo-25hz.json` (KartBox: 25 Hz, σ 0.5 m, 1.3 MB) and `fixtures/demo-1hz.json` (phone: 1 Hz, σ 1.5 m) both use the format `{ track: Track, fixes: GpsFix[] }`. Each has 8 laps of ~47.5 s ± 0.9 s on the demo circuit, with coordinates rounded to 1e-7°.

They are generated by `scripts/make-fixtures.ts`. No TS runner is installed, so Jest writes them:

```bash
GENERATE_FIXTURES=1 npx jest -c packages/timing-core/jest.config.js --rootDir packages/timing-core make-fixtures
```

`test/fixtures.test.ts` checks that the committed files match the generator exactly, stay under 2 MB, and are timed within the accuracy budget.

## Checks

```bash
npx tsc --noEmit -p packages/timing-core
npx eslint packages/timing-core/src --max-warnings 0
npx jest -c packages/timing-core/jest.config.js --rootDir packages/timing-core --coverage
```
