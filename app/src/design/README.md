# Design system — Chrono Karting

Everything visual comes from `@/design`. Feature code never hard-codes a colour, a font size or a
spacing value: it uses `useTheme()` and the components below.

```tsx
import { Screen, Text, Button, ActivityCard, useTheme } from '@/design';
```

## Principles

1. **Instrument, not decoration.** Direction « Cockpit » (`.design/DIRECTION.md`, rules in
   `.design/GUIDE.md`). Dark by default (`#070B14`), dense but calm data, every figure readable at a
   glance. The signature is the segmented gauge on flat panels; colour carries meaning, never
   ornament: no halo, gradient or blur.
2. **One obvious action per screen.** One `primary` button; everything else is `secondary`,
   `ghost` or a list row. Depth is one tap away (cards and rows open details).
3. **Numbers never jump.** All figures use tabular figures (`fontVariant: ['tabular-nums']`) in
   Barlow Condensed; running clocks use `NumericText monospaceDigits` or the Live UI-thread clock.
4. **Never colour alone.** Deltas carry a sign (`−` U+2212 / `+`) and an arrow; signal bars carry a
   count; battery carries a level. Green / red are reserved for faster / slower.
5. **Accessible by construction.** AA contrast (measured below), 44 pt targets, roles, labels and
   states on every interactive component, system text size honoured with per-variant caps.
6. **Haptics on key events only**: lap, sector, best lap, toggles, confirmations (`haptic()`).

## Accent colour — « Cockpit »

Dark `#5AA8FF`, light `#0E5AA7` (same hue, 210-212°, in both themes). Why:

- the cyan-blue of the legacy icon, shifted so that it stays 49-52° away from the best-lap violet
  (`personalBest`): « Lap 7 » and « ★ best » no longer merge in the light theme;
- cold, technical, readable in sunlight; far from orange (Strava) and red (COROS), and distinct from
  the semantic green / red of deltas, so the accent never reads as « faster » or « slower »;
- never used for the map cursor (the first speed steps are blue): cursor and selection use `text`
  with a `bg` 2 pt outline.

## Tokens (`tokens.ts`)

| Token        | Values                                                                                                                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Grid         | 4 pt: `space(n) = 4n` (`space(4)` = 16). Screen padding 16, card padding 16, list rows ≥ 56                                                                                                |
| Radius       | `xs 2` (gauge ticks) · `sm 6` · `md 12` · `lg 20` (sheets, top only) · `pill 999`                                                                                                          |
| Elevation    | `0` · `1` (cards) · `2` (floating) · `3` (sheets) — iOS shadow + Android elevation                                                                                                         |
| Durations    | `fast 150` · `base 250` (`standard`) · `slow 400` (`emphasis`) · `live 450` (background blend) — see [motion](./motion/README.md)                                                          |
| Touch target | `HIT = 44` (`theme.hitSlop`)                                                                                                                                                               |
| Speed scale  | 7 stops blue → yellow per theme (`colors.speedScale`), monotonic lightness also under protan/deutan/tritan simulation (tested)                                                             |
| Sectors      | 6 Okabe-Ito–based colours (`colors.sectors`)                                                                                                                                               |
| Live         | `liveColors`: always dark; neutral `#070B14` → faster `#0B7140` / slower `#A11F1A`; `liveGlass` (white 10 % fill + 22 % outline, no blur); `liveGauge` (lit `#FFFFFF` / unlit `#FFFFFF33`) |
| Gauge        | `gaugeMetrics`: gap 2, tick 8 × 16 (6 to 16 in the app, 28 on Live), radius `xs`                                                                                                           |

Extra colours beyond the contract (`DesignColors`): `pressed`, `scrim`, `textFaint` (large text, units
and the **outline of every interactive element**, ≥ 3:1; `border` is decorative only), `accentSoft`,
`sectors`.

## Typography

Text in **Inter**, titles and all numbers in **Barlow Condensed** (narrow, technical, big figures fit
landscape), code / IDs in **JetBrains Mono**. Load them with `useDesignFonts()` (keep the splash up
until it resolves; the system fonts are a safe fallback).

| Variant               | Font                 | Size / line | Font-scale cap                    |
| --------------------- | -------------------- | ----------- | --------------------------------- |
| `display`             | Barlow Condensed 700 | 36 / 40     | 1.4                               |
| `title`               | Inter 700            | 22 / 28     | 1.6                               |
| `headline`            | Inter 600            | 17 / 22     | 1.8                               |
| `body` / `bodyStrong` | Inter 400 / 600      | 16 / 22     | 2                                 |
| `label` (uppercase)   | Inter 600            | 12 / 16     | 1.8                               |
| `caption`             | Inter 400            | 13 / 18     | 1.8                               |
| `mono`                | JetBrains Mono 500   | 13 / 18     | 1.6                               |
| `numericXL`           | Barlow Condensed 700 | 112 / 116   | 1 (Live is sized to the viewport) |
| `numericL`            | Barlow Condensed 600 | 56 / 60     | 1.15                              |
| `numericM`            | Barlow Condensed 600 | 32 / 36     | 1.3                               |
| `numericS`            | Barlow Condensed 600 | 20 / 24     | 1.5                               |

## Theme

```tsx
<ThemeProvider
  preference={settings.theme} // controlled: follows reloads (erase all, backup restore)
  onPreferenceChange={(p) => void update({ theme: p })}
>
  …
</ThemeProvider>;

const theme = useTheme(); // contract Theme + typography, durations, elevation
const [pref, setPref] = useThemePreference(); // 'system' | 'dark' | 'light'
```

`preference` (controlled) always wins and is followed when it changes; `setPreference` then only
calls `onPreferenceChange`, the app store flows back. `initialPreference` (uncontrolled, read at
mount) still works when `preference` is omitted. Dark is the default and the fallback when the OS
has no preference. `forceScheme` forces a scheme
(tests, previews; `ShareCard` and `LiveDisplay` are always dark).

## Components

Reference look: `.design/system/index.html` (light / dark switch, every state); rules: `.design/GUIDE.md`.
Interactive outlines are `textFaint` (never `border`, which is decorative); disabled = 40 %; pressed =
the `pressed` veil over the fill.

| Component                                | Key props                                                                                                                                                                        | Notes                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Screen`                                 | `scroll`, `edges`, `padding`, `footer`, `refreshControl`                                                                                                                         | Safe area + status bar matching the theme                                                                                                                                                                                                                                                                                                                                                                             |
| `Text`                                   | `variant`, `color`, `align`, `tabular`                                                                                                                                           | Applies the variant's font-scale cap                                                                                                                                                                                                                                                                                                                                                                                  |
| `NumericText`                            | `value` (pre-formatted), `variant`, `color` / `rawColor`, `monospaceDigits`, `fontSize`                                                                                          | Tabular; spoken label with `-` instead of U+2212                                                                                                                                                                                                                                                                                                                                                                      |
| `Button`                                 | `label`, `variant` (`primary` · `secondary` · `ghost` · `danger`), `size` (`sm` 36 · `md` 52 · `lg` 60), `icon`, `loading`, `error`, `disabled`, `block`, `haptic`               | Radius `md`; secondary = `surfaceAlt` + `textFaint` outline; danger label = `bg`; `loading` keeps the label next to the spinner; `error` = 2 pt `danger` outline (label « Retry »); hit slop to 44 pt                                                                                                                                                                                                                 |
| `IconButton`                             | `icon`, `accessibilityLabel` (required), `variant` (`plain` · `tonal` · `filled`), `selected`                                                                                    | 44 pt rounded square (radius `md`); `tonal` = secondary look                                                                                                                                                                                                                                                                                                                                                          |
| `Card`                                   | `variant` (`surface` · `outline` · `sunken`), `elevation` (0), `padding` (3 = 12 pt), `onPress`                                                                                  | Flat: `surface` + 1 px `border`, radius `md`, no shadow, both themes                                                                                                                                                                                                                                                                                                                                                  |
| `ActivityCard`                           | `title`, `date`, `subtitle`, `trace`, `metrics` (exactly 3), `personalBest`, `onPress`                                                                                           | Session card: trace + title + date + 3 figures; best lap = ★ `Badge`                                                                                                                                                                                                                                                                                                                                                  |
| `Metric`                                 | `label`, `value`, `unit`, `deltaMs`, `size` (`S` · `M` · `L`)                                                                                                                    | Stat tile: `label` caps + `numeric*`; read as one sentence                                                                                                                                                                                                                                                                                                                                                            |
| `DeltaBadge`                             | `deltaMs`, `digits`, `size`, `personalBest`                                                                                                                                      | Sign + arrow + colour, « 0.42 s faster »                                                                                                                                                                                                                                                                                                                                                                              |
| `Badge`                                  | `label`, `tone` (`best` · `faster` · `slower` · `warning` · `danger` · `accent` · `neutral`), `glyph`                                                                            | Pill, glyph (★ ▲ ▼) + caps label, semantic outline and text on `surfaceAlt`; not interactive                                                                                                                                                                                                                                                                                                                          |
| `LapRow`                                 | `n`, `time`, `best`, `selected`, `invalid`, `deltaMs`, `sectors`, `onPress`, `accessibilityLabel`                                                                                | Lap list line; best = `accentSoft` + 🏆 icon, selected = 2 pt `text` outline; delta with ▲ / ▼                                                                                                                                                                                                                                                                                                                        |
| `ListItem`                               | `title`, `subtitle`, `icon`, `value`, `right`, `chevron`, `destructive`, `onPress`                                                                                               | ≥ 56 pt row                                                                                                                                                                                                                                                                                                                                                                                                           |
| `SectionHeader`                          | `title`, `action` (`{ label, onPress, testID? }`)                                                                                                                                | Header role                                                                                                                                                                                                                                                                                                                                                                                                           |
| `Segmented`                              | `options`, `value`, `onChange`, `testID` (options get `${testID}-${value}`)                                                                                                      | `textFaint` outline, selected = `accent` fill, 44 pt options; radio group, haptic                                                                                                                                                                                                                                                                                                                                     |
| `Toggle`                                 | `value`, `onValueChange`, `label`                                                                                                                                                | Off = `surface` + `textFaint` outline; on = `accent`; switch role                                                                                                                                                                                                                                                                                                                                                     |
| `TextField`                              | `label`, `value`, `onChangeText`, `placeholder`, `keyboardType`, `multiline`, `unit`, `hint`, `error`, `disabled`, `trailing`, `style`                                           | 48 pt, radius `sm`, `textFaint` outline, focus = `accent` ring, error = `danger` + ▲ message                                                                                                                                                                                                                                                                                                                          |
| `NumberField`                            | `value: number \| null`, `onChangeValue`, `min`, `max`, `step`, `decimals`, `integer`, `stepper`, `unit`, `locale`                                                               | Decimal pad, `,` or `.` accepted, clamps on blur, − / + buttons (44 pt)                                                                                                                                                                                                                                                                                                                                               |
| `Chip`                                   | `label`, `selected`, `icon`, `onPress`                                                                                                                                           | 44 pt; off = `textFaint` outline, on = `accentSoft` + `accent` outline                                                                                                                                                                                                                                                                                                                                                |
| `Sheet`                                  | `visible`, `onClose`, `title`                                                                                                                                                    | Bottom sheet: radius `lg` on top, `textFaint` handle, level-3 shadow, `scrim` closes it                                                                                                                                                                                                                                                                                                                               |
| `EmptyState`                             | `icon`, `title`, `message`, `action`                                                                                                                                             | `textFaint` icon 48, `headline`, one sentence, one primary button                                                                                                                                                                                                                                                                                                                                                     |
| `SegmentedGauge`                         | `accessibilityLabel` (required), `value` (0-1) or `deltaMs`, `valueText`, `segments`, `tone`, `height`, `tickWidth`, `stretch`, `onDark`, `animateIn` (at mount only)            | Signature gauge. Delta: 24 ticks × 0.05 s, faster fills right, slower left (saturates at ±0.6 s). Battery 8 ticks (`batteryGauge`), GPS 5 (`signalGauge`), progression 5-16. Lit = semantic colour, unlit = `surfaceAlt`; Live = white ticks, never animated. Spoken value « 12 % » or « -0,10 s » (`accessibilityValue.text`). Entry 100 ms per tick, 12 ms apart (≤ 400 ms), at mount only, off under Reduce Motion |
| `SignalIndicator`                        | `quality` (`none` · `poor` · `fair` · `good`), `hz`, `onDark`                                                                                                                    | 5-tick `SegmentedGauge` + rate                                                                                                                                                                                                                                                                                                                                                                                        |
| `BatteryIndicator`                       | `pct`, `charging`, `showPercent`                                                                                                                                                 | 8-tick `SegmentedGauge`: `warning` < 30 %, `danger` < 15 %, `accent` while charging                                                                                                                                                                                                                                                                                                                                   |
| `cockpitTabScreenOptions` / `cockpitTab` | theme; icon, title, testID                                                                                                                                                       | Options for expo-router `<Tabs>`: hairline on top, no pill, active = accent + filled icon + bold label                                                                                                                                                                                                                                                                                                                |
| `Divider`                                | `inset`, `vertical`                                                                                                                                                              | Hairline                                                                                                                                                                                                                                                                                                                                                                                                              |
| `Icon`                                   | `name`, `size`, `color` / `rawColor`, `strokeWidth`, `filled`                                                                                                                    | 39 pictograms of `.design/icons/*.svg` (`iconNames`), 24 grid, 1.75 pt stroke, square caps, mitred joins; regenerate `icons.ts` with `node app/scripts/gen-icons.mjs`                                                                                                                                                                                                                                                 |
| `TraceThumbnail`                         | `points`, `width`, `height`, `colorBySpeed`, `closed`, `showStart`                                                                                                               | Projected, simplified SVG trace                                                                                                                                                                                                                                                                                                                                                                                       |
| `LiveDisplay`                            | `lapTimeMs` / `lapTimeValue` (SharedValue), `deltaMs`, `lastLapMs`, `bestLapMs`, `predictedMs`, `lapN`, `sector`, `sectorCount`, `signal`, `signalHz`, `orientation`, `viewport` | Presentation only (see below)                                                                                                                                                                                                                                                                                                                                                                                         |
| `ShareCard`                              | `trackName`, `date`, `bestLapMs`, `stats` (3), `trace`, `kicker`, `width`, `ref`                                                                                                 | 4:5 share image (see below)                                                                                                                                                                                                                                                                                                                                                                                           |
| `BrandMark`                              | `size`, `tile`                                                                                                                                                                   | Stopwatch mark, used discreetly                                                                                                                                                                                                                                                                                                                                                                                       |
| `Gallery`                                | —                                                                                                                                                                                | Internal demo screen of every component (mount it in a developer menu)                                                                                                                                                                                                                                                                                                                                                |

Motion components (`./motion`): `Skeleton` (`surfaceAlt` + `pressed` band, 1.2 s; still under Reduce
Motion), `ToastProvider` / `useToast` (`surfaceAlt`, semantic icon, level-2 shadow, 3 s, 5 s with an
action), `FadeIn`, `PressableScale`, `AnimatedNumber`, `PullToRefresh`.

### Showcase ↔ code (replaces Code Connect, unavailable on the Figma Starter plan)

| Section of `.design/system/index.html`               | Code                                                                                                       |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Couleurs, échelle de vitesse et secteurs             | `tokens.ts` (`darkColors`, `lightColors`, `speedScale*`, `sectors`)                                        |
| Typographie                                          | `tokens.ts` (`typography`), `components/Text.tsx`, `components/NumericText.tsx`                            |
| Boutons                                              | `components/Button.tsx`                                                                                    |
| Icône-bouton, puces, segmented, interrupteur, badges | `components/IconButton.tsx`, `Chip.tsx`, `Segmented.tsx`, `Toggle.tsx`, `Badge.tsx`                        |
| Champs                                               | `components/TextField.tsx`, `NumberField.tsx`                                                              |
| Navigation (barre d'onglets, en-tête d'écran)        | `components/TabBar.tsx` (used by `app/(tabs)/_layout.tsx`); screen titles = `Text variant="display"`       |
| Jauge segmentée                                      | `components/SegmentedGauge.tsx`, `BatteryIndicator.tsx`, `SignalIndicator.tsx`                             |
| Cartes (session, tuile de stat, circuit)             | `components/Card.tsx`, `ActivityCard.tsx`, `Metric.tsx`                                                    |
| Liste de tours, secteurs, barres de delta            | `components/LapRow.tsx`, `DeltaBadge.tsx`, `SegmentedGauge.tsx` (delta mode)                               |
| Graphes                                              | `features/charts/Charts.tsx`, `features/map/`                                                              |
| Retours : feuille, toast, vide, squelette            | `components/Sheet.tsx`, `motion/Toast.tsx`, `components/EmptyState.tsx`, `motion/Skeleton.tsx`             |
| Live                                                 | `components/LiveDisplay.tsx`, `liveFigures.ts` (white figures under a flash), `features/live/LapFlash.tsx` |
| Icônes                                               | `icons.ts` (generated from `.design/icons/*.svg`), `components/Icon.tsx`                                   |
| Mouvement, rayons, espacements                       | `motion/`, `tokens.ts` (`radius`, `space`, `durations`, `elevation`)                                       |

Autres fichiers de `components/` et `motion/` (tous exportés par `@/design`, sauf indication) : `Screen.tsx`, `ListItem.tsx`, `Divider.tsx`, `SectionHeader.tsx`, `TraceThumbnail.tsx`, `ShareCard.tsx`, `BrandMark.tsx`, `Gallery.tsx`, et `motion/` (`FadeIn`, `PressableScale`, `AnimatedNumber`, `PullToRefresh`, `Skeleton`, `Toast`).

Helpers: `formatTime`, `formatDeltaMs`, `deltaTone` (worklets), `haptic(kind)`, `contrastRatio`,
`mix`, `compose`, `withAlpha`, `simulateColorVision`, `projectTrace` / `simplify` / `toPathD` / `speedRuns`.

### Examples

```tsx
<ActivityCard
  title={session.name}
  date={session.startedAt}
  subtitle={track.name}
  trace={bestLap.points}
  personalBest={isRecord}
  metrics={[
    { label: t('bestLap'), value: formatLap(best), highlight: isRecord },
    { label: t('laps'), value: String(laps.length) },
    { label: t('topSpeed'), value: '78', unit: 'km/h' },
  ]}
  onPress={() => router.push(`/sessions/${session.id}`)}
/>

<Metric label={t('best')} value="1:00.87" deltaMs={-420} size="L" />
<Button label={t('start')} icon="play" size="lg" block haptic="success" onPress={start} />
```

### Jauge, badge, ligne de tour, barre d'onglets

```tsx
// Écart au tour de référence : 24 graduations, plus rapide à droite
<SegmentedGauge accessibilityLabel={t('live.delta')} deltaMs={delta} animateIn />

// Batterie : 8 graduations, la couleur suit le niveau (BatteryIndicator la règle déjà)
<SegmentedGauge accessibilityLabel={t('kartbox.battery')} value={pct / 100} segments={8} tone="good" />

<Badge label={t('bestLap')} tone="best" glyph="★" />

<LapRow
  n={3}
  time={formatTime(lap.ms)}
  best={isBest}
  selected={selectedLap === 3}
  deltaMs={lap.deltaMs}
  accessibilityLabel={t('laps.row', { n: 3 })}
  onPress={() => select(3)}
/>

// Options de la barre d'onglets (expo-router)
<Tabs screenOptions={cockpitTabScreenOptions(theme)}>
  <Tabs.Screen name="index" options={cockpitTab('flag', t('tabs.track'), 'tab-track')} />
</Tabs>;
```

- `SegmentedGauge` : `accessibilityLabel` est obligatoire (la jauge n'a pas de texte). La valeur lue
  par le lecteur d'écran est « 12 % » ou un écart signé en secondes (« -0,10 s »). `tone` accepte
  `accent`, `faster`, `slower`, `good`, `fair`, `poor`, `neutral`. `animateIn` ne joue qu'au montage.
- `Badge` : `tone` = `best`, `faster`, `slower`, `warning`, `danger`, `accent` ou `neutral`. Sans
  `glyph`, le glyphe par défaut du ton est affiché (★ ▲ ▼). Un badge n'est pas interactif : pour un
  bouton, utiliser `Chip`.
- `LapRow` : rôle `button` seulement s'il a un `onPress`. Le tour record a un fond `accentSoft` et
  une étoile ; le tour sélectionné a un liseré `text` de 2 pt (jamais `accent`).
- `TabBar` : `TAB_BAR_HEIGHT` = 56 pt, filet `border` en haut, pas de pilule. Onglet actif = accent,
  icône pleine, libellé gras (12 pt minimum). Utilisé dans `app/src/app/(tabs)/_layout.tsx`.

### Text input (`TextField`, `NumberField`)

```tsx
<TextField label={t('karts.name')} value={name} onChangeText={setName} testID="karts-name" />
<TextField label={t('setup.notes')} value={notes} onChangeText={setNotes} multiline />
<TextField label={t('rename.label')} value={name} onChangeText={setName} error={err} />

<View style={{ flexDirection: 'row', gap: theme.space(3) }}>
  <NumberField label={t('setup.pressureFront')} unit="bar" value={front} onChangeValue={setFront}
    min={0.3} max={2} step={0.05} style={{ flex: 1 }} testID="setup-pressure-front" />
  <NumberField label={t('setup.sprocketRear')} value={sprR} onChangeValue={setSprR}
    integer min={50} max={99} style={{ flex: 1 }} />
</View>
```

- The visible label is also the input's accessibility label; `hint` and `error` are read as the
  accessibility hint, the error is a polite live region, shown in `danger` with a warning icon
  and a 2 pt border (never colour alone).
- Box ≥ 44 pt (88 pt multiline), body type with the variant's font-scale cap, tabular figures for
  numeric keyboards, disabled = not editable + dimmed + `accessibilityState.disabled`.
- The field does not stretch by itself: give `style={{ flex: 1 }}` to fields sharing a row.
- `NumberField` keeps the typed text (so `1,` stays while typing), emits `parseLocaleNumber(text)`
  on each edit (null when empty), shows "Between … and …" while out of range and clamps / rounds
  to `decimals` (default: decimals of `step`) on blur. Helpers: `parseLocaleNumber`,
  `formatLocaleNumber`, `decimalSeparator`, `stepDecimals`.

### LiveDisplay

Landscape first: the delta fills ~58 % of the width, the running lap time ~42 %, last / best /
predicted along the bottom; portrait stacks delta above the clock. The background blends from
neutral to green (faster) or red (slower) over 450 ms, with a minimum tint as soon as a delta
exists and full colour at `±deltaRangeMs` (default 1 s). White figures stay ≥ 5:1 on every tint.

Règles Live (à respecter dans chaque écran Live) :

- Fond : neutre `#070B14`, mélangé vers vert ou rouge sur 450 ms. Zone morte `LIVE_DEADBAND_MS` = 25 ms
  (demi-graduation) : sous ce seuil, le fond, l'étiquette ▲ / ▼ et la jauge restent neutres ensemble.
- Chiffres sous le flash de tour : tous blancs (`liveFigureColor`). Libellés en `text` blanc, 14 pt
  minimum. Aucun texte sous 14 pt.
- Jauge d'écart : graduations blanches allumées / `#FFFFFF33` éteintes, **sans animation**, mise à
  jour instantanée, 10 Hz au maximum.
- Éléments interactifs : 64 pt. Indicateurs non interactifs (secteurs S1 / S2 / S3, état) : 44 pt,
  sans bordure de bouton, rôle texte.
- Écran toujours sombre, paysage ; le composant ne change pas l'état du système (écran allumé, rotation
  gérés par la route).

Drive the clock at display rate without React renders:

```tsx
const clock = useSharedValue(0);
useFrameCallback(() => { clock.value = now() - lapStart; });
<LiveDisplay lapTimeMs={null} lapTimeValue={clock} deltaMs={delta} … />
```

Test ids sit on the accessible blocks (iOS hides children of an `accessible` view), each with an
accessibility label holding the value: `live-delta` ("Delta -0.42"), `live-clock` ("Lap time
42.3", value at the last render), `live-last`, `live-best`, `live-predicted`. The raw figures
keep `live-delta-text` / `live-clock-text` (Android, Jest).

Keep the screen awake and lock landscape in the route (app agent); the component never changes
system state.

### ShareCard

Always dark, 4:5, designed at 360 pt and scaled with `width`. Capture with
`captureRef(ref, { format: 'png', width: 1080, height: 1350 })`. Brand mark and app name are small
and bottom-right.

## Accessibility — measured contrast (WCAG 2.x)

Asserted in `__tests__/tokens.test.ts` (fails if a token change breaks AA).

| Pair                                    | Dark bg | Dark surface | Dark surfaceAlt | Light bg | Light surface | Light surfaceAlt |
| --------------------------------------- | ------- | ------------ | --------------- | -------- | ------------- | ---------------- |
| `text`                                  | 17.71   | 16.25        | 14.49           | 16.60    | 18.63         | 15.16            |
| `textDim`                               | 8.99    | 8.25         | 7.36            | 6.33     | 7.10          | 5.78             |
| `textFaint` (large text / UI only)      | 5.16    | 4.73         | 4.22            | 3.94     | 4.42          | 3.60             |
| `accent`                                | 7.95    | 7.29         | 6.50            | 6.16     | 6.91          | 5.62             |
| `faster`                                | 10.24   | 9.39         | 8.38            | 5.43     | 6.10          | 4.96             |
| `slower`                                | 7.04    | 6.46         | 5.76            | 5.22     | 5.85          | 4.76             |
| `personalBest`                          | 8.83    | 8.10         | 7.23            | 5.94     | 6.67          | 5.43             |
| `warning`                               | 12.42   | 11.40        | 10.16           | 5.64     | 6.33          | 5.15             |
| `danger`                                | 7.31    | 6.71         | 5.98            | 5.83     | 6.54          | 5.32             |
| `onAccent` on `accent` (primary button) | 7.57    |              |                 | 6.91     |               |                  |
| `bg` on `danger` (danger button)        | 7.31    |              |                 | 5.83     |               |                  |

| Live (always dark)                   | neutral `#070B14` | faster `#0B7140` | slower `#A11F1A` |
| ------------------------------------ | ----------------- | ---------------- | ---------------- |
| `text` `#FFFFFF`                     | 19.68             | 6.09             | 7.70             |
| `textDim` `#E6EBF0`                  | 16.41             | 5.07             | 6.42             |
| `personalBest` `#D9C2FF` (huge text) | 12.29             | 3.80             | 4.81             |
| `accent` `#B3D6FF` (huge text)       | 13.10             | 4.05             | 5.13             |

Under a lap flash (peak 0.9) every figure is white (`liveFigureColor`, rule 2.7 of the direction):
the best-lap violet blends to white from 30 % of the flash peak on. The flash colours keep white
≥ 3:1 at the peak; `liveFlashColors.faster` is `#0F7F46` (amendment of 2026-12-01: still visible on the
already-green background, luminance ratio 1.20).

Other rules:

- **Targets**: every pressable is ≥ 44 × 44 pt (`minHeight` / `minWidth` or `hitSlop`).
- **Text size**: `allowFontScaling` stays on; each variant has a `maxFontSizeMultiplier` cap. Live
  figures are sized to the viewport and not scaled further; Live labels cap at 1.3.
- **Screen readers**: roles (`button`, `switch`, `header`, `radiogroup` / `radio`, `text`), states (`disabled`,
  `busy`, `checked`, `selected`), labels in the current language; numbers spoken with `-`.
- **Reduce Motion**: movement and scale become fades (or nothing) everywhere — see [motion](./motion/README.md).
- **Colour vision**: speed scale order tested under protanopia / deuteranopia / tritanopia
  (Machado 2009); faster / slower differ in lightness, plus sign and arrow.

### Réduire les animations (Reduce Motion)

Le réglage système est lu par `useMotion()` (`motion/useMotion.ts`). Quand il est activé :

- jauges : pleines d'un coup (`animateIn` ignoré) ;
- tracé de la carte et des graphes : affiché d'emblée, sans dessin ;
- flash de tour : remplacé par un fondu de 150 ms ;
- squelettes : fixes (pas de reflet) ;
- mouvements et échelles : remplacés par des fondus, ou rien.

Un composant qui anime doit passer par `useMotion()`, jamais tester le réglage lui-même.

## Motion

Animations, micro-interactions, toasts, skeletons, pull to refresh, Live flash and chart drawing
live in [`motion/`](./motion/README.md): tokens (durations, curves, springs), when to use what,
Reduce Motion rules and the Live screen constraints. Read it before animating anything.

## Brand assets

SVG sources in `app/assets/brand-src/*.svg` (geometric stopwatch with a cyan hand and a small
checkered flag, redrawn from the legacy icon). Rasterise with:

```sh
node app/assets/brand-src/render.mjs
```

It uses CanvasKit (`canvaskit-wasm`, already installed with Skia) and writes `icon.png`,
`android-icon-{foreground,background,monochrome}.png`, `splash-icon.png` (1024 px) and
`favicon.png` (48 px) into `app/assets/images/`, at the paths `app.json` already uses.

## Tests

`__tests__/tokens.test.ts` (contrast, colour vision, formatters, theme resolution, Live flash rule),
`__tests__/segmentedGauge.test.tsx` (gauge rules, rendering, entry, contrast),
`__tests__/cockpitComponents.test.tsx` (sizes, outlines, states, Badge, LapRow, icons, tab options),
`__tests__/components.test.tsx` (rendering, accessibility labels and states, NumericText,
DeltaBadge, LiveDisplay colour by delta sign, ShareCard), `__tests__/fields.test.tsx` (TextField,
NumberField, number parsing) and `__tests__/reanimatedMock.test.tsx` (the mock itself, and the
Live screen rendered with it). Reanimated 4.7's official mock crashes under jest-expo, so
`app/package.json` maps `react-native-reanimated` to `__tests__/mocks/reanimated.tsx` for every
test of the app. It covers what app/src uses: shared values (stable, `.value` / `get` / `set`,
a write outside render re-renders the owner), `useAnimatedStyle` / `Props`, `useDerivedValue`,
`useAnimatedReaction`, `useFrameCallback`, `withTiming` / `Spring` / `Delay` / `Repeat` /
`Sequence` / `Decay` / `Clamp` (instant, callbacks fire with `finished = true`), `cancelAnimation`,
`runOnJS` / `runOnUI`, `interpolate` (with extrapolation), `interpolateColor`, the full `Easing`
set, layout animation builders (no-op), `Animated.View/Text/Image/ScrollView/FlatList`.
Frame callbacks run once per commit; drive the clock with the helpers:

```ts
import { advanceFrames, resetFrameClock } from '@/design/__tests__/mocks/reanimated';
await act(async () => advanceFrames(500)); // 500 ms of 16 ms frames
```

Autres fichiers de test : `__tests__/qaFixes.test.tsx` (corrections de revue) et
`motion/__tests__/motion.test.tsx` (tokens de mouvement, Reduce Motion). Le test de flash Live est un
vrai test de rendu depuis D3 (`features/live/__tests__/liveMotion.test.tsx`).

`react-native-worklets` is still mocked per test file (`scheduleOnRN`, `scheduleOnUI`).
