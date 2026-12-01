# Motion — Chrono Karting

Motion explains what changed. It never decorates, never delays, and never touches the running
clock. Everything is imported from `@/design`.

```tsx
import { FadeInItem, PressableScale, Skeleton, useMotion, useToast } from '@/design';
```

## Rules

1. **UI thread only.** Animations are Reanimated shared values (`withTiming`, `withSpring`,
   `useAnimatedStyle`/`Props`), Skia props or SVG animated props. On the Live screen nothing
   animates on the JS thread: a lap event writes shared values and triggers no React render.
2. **Reduce Motion is law.** `useMotion().reduced` (system setting): movement, scale, parallax and
   waves become a plain fade, or nothing. Every component below does it for you. Test it with
   `setReducedMotion(true)` from `design/__tests__/mocks/reanimated`.
3. **Short.** 150 ms for feedback, 250 ms for things entering or leaving, 400 ms for the one thing
   that must be noticed. A cascade never exceeds 8 steps.
4. **Information first.** A screen reader always gets the final value (AnimatedNumber), decorative
   layers (skeletons, flash, indicators) are hidden from it, toasts are live regions.
5. **The Live clock is untouchable.** No flash, pulse or bar may cover, delay or blur the figures:
   the flash sits behind them (`LiveDisplay underlay`).

## Tokens

| Token            | Values                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `motionDurations` | `fast 150` · `standard 250` · `emphasis 400` (also `tokens.durations` `fast` / `base` / `slow`) |
| `motionCurves`   | `standard` (moves), `decelerate` (enters), `accelerate` (leaves) — cubic Béziers            |
| `motionSprings`  | `gentle` (sheets, toasts), `snappy` (press), `bouncy-sobre` (one small overshoot, best lap) |
| Cascade          | `STAGGER_MS 40`, capped at `STAGGER_MAX_ITEMS 8` (`staggerDelay(i)`)                        |

`useMotion()` returns `{ reduced, durations, curves, springs, timing(duration, curve), enterOffset }`.

## When to use what

| Need                                   | Use                                                                 |
| -------------------------------------- | ------------------------------------------------------------------- |
| Something tappable that is not a Button/Card/ListItem | `PressableScale` (`scaleTo`, `haptic`, style function OK) |
| A list that appears                    | wrap each row in `FadeInItem index={i}`                             |
| A block that appears once              | `FadeIn` (`delayMs`, `offset`)                                       |
| A figure that changes (summary, stats) | `AnimatedNumber` or `Metric roll={{ value, format }}` — never Live  |
| Content loading                        | `Skeleton` with the shape of the content, container `accessibilityState={{ busy: true }}` |
| Undo instead of confirm                | `useToast().show({ message, action: { label, onPress } })`          |
| A bottom sheet                         | `Sheet` (uses `useSheetTransition`); own sheet: `SheetTransition`    |
| Pull to refresh                        | `PullToRefresh` (chrono indicator on iOS, themed native on Android) |
| A trace or chart line                  | `useDrawIn` (draw once) + `useCrossfadeLayers` / `useLayerOpacity` (data change) |
| Measuring smoothness                   | `useFpsProbe` / `startJsFrameProbe` (dev only)                        |

Already built in: `Button`, pressable `Card` and `ActivityCard`, pressable `ListItem` sink on press;
`Sheet` slides (fades under Reduce Motion) and closes by dragging its handle; `EmptyState` fades
in; `LiveDisplay` has the delta bar, the best-lap celebration and an `underlay` slot.

## Examples

```tsx
// cascade
{sessions.map((s, i) => (
  <FadeInItem key={s.id} index={i}>
    <ActivityCard {...s} onPress={() => open(s.id)} />
  </FadeInItem>
))}

// undo
const toast = useToast();
remove(id);
toast.show({ message: t('sessions:deleted'), action: { label: t('common:actions.undo'), onPress: () => restore(id) } });

// rolling figure
<Metric label={t('summary.best')} value={lap(best)} roll={{ value: best, format: lap }} />
<AnimatedNumber value={best} format={lap} variant="numericL" color="personalBest" />

// loading
<View accessibilityState={{ busy: true }}>
  <Skeleton height={72} radius={20} />
</View>
```

## Components

- **PressableScale** — snappy spring to `scaleTo` (0.97) while pressed; under Reduce Motion it dims
  to 0.75 instead. Props of `Pressable` + `scaleTo`, `haptic`; `style` may be a function of
  `{ pressed }`.
- **FadeIn / FadeInItem** — once, at mount: opacity 0 → 1 and 12 pt rise (decelerate, 250 ms);
  fade only under Reduce Motion. `FadeInItem` delays by `staggerDelay(index)`.
- **AnimatedNumber** — `value`, `format`, `variant`, `color` / `rawColor`, `align`, `from` (roll
  start on mount, default 0, `null` = no roll), `durationMs`. Tabular figures; the accessibility
  label is always the final formatted value; Reduce Motion shows it directly. The roll updates
  text from the UI clock through the JS thread, so it is for calm screens only.
- **Skeleton** — a `pressed` band sweeps across the `surfaceAlt` block (1.2 s, UI thread); under
  Reduce Motion it stays still. Hidden from screen readers.
- **Toast** — `surfaceAlt` with a semantic icon (`tone`: neutral, success, warning, danger), one at a time; slides up from the bottom with the gentle spring (fades under Reduce
  Motion), light haptic, polite live region (+ explicit announcement on iOS), closes after
  `durationMs` (3 s; 5 s when it has an action, so « Undo » stays reachable), by swiping down or sideways, by the screen reader escape gesture, or after
  its action. `testID`s: `toast`, `toast-action`.
- **useSheetTransition / SheetTransition** — `{ mounted, progress, panelStyle, backdropStyle }`:
  gentle spring in, accelerate out, stays mounted until the exit ends.
- **PullToRefresh / RefreshIndicator** — a small stopwatch: the hand follows the pull, then sweeps
  while refreshing; still hand and breathing dial under Reduce Motion.
- **fpsProbe** — `useFpsProbe({ onReport })` counts frames and missed frames on the UI thread
  (frame callback) and the JS thread (rAF); `formatFrameReport(r)` prints one line for
  `.team/PERF.md`.

## Live screen

- **Line crossing**: flash behind the figures — green (`liveFlashColors.faster`) when the lap beats
  the reference, red when slower, violet for a new best lap, cyan without a reference — with the
  matching haptic (heavy tap / warning / success). Rise 80 ms, hold `flashHoldMs`, fade 700 ms.
- **Best lap**: « Best » pulses once (`bouncy-sobre`; no scale under Reduce Motion) and a violet
  border glows ~1.4 s. No confetti.
- **Delta bar** under the delta figure: fills right when faster, left when slower, glides 220 ms
  between updates on the UI thread (jumps under Reduce Motion). Decorative: the figure is spoken.
- **Stop**: the first-session tip sits above the Stop button; tapping Stop or pressing back shows
  « hold to finish » for 4 s.

## Traces and charts

Charts (`features/charts`) draw their lines in with Skia `end` (900 ms) and cross-fade (250 ms)
when the data changes; the friction circle and progression dots fade in. The offline track map
(`SvgTrackMap`) draws by stroke dash offset with Reanimated animated props, then shows its dots;
editable maps (track editor) stay static. Under Reduce Motion, whole lines fade in.

## Decisions

- No shared element transitions: `ENABLE_SHARED_ELEMENT_TRANSITIONS` is off by default in
  Reanimated 4.7 (experimental flag). Card → detail is a press scale + the screen's fade.
- Toast and Sheet swipes use `PanResponder`: Gesture Handler 3.3 needs its native module set up in
  Jest (`setGestureHandlerConfig`), which the shared Jest config does not do.
- `runOnJS` (Reanimated) rather than `scheduleOnRN` (worklets) inside motion: `react-native-worklets`
  cannot be imported under Jest without a per-file mock.
