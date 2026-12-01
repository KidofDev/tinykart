/**
 * Skia charts: speed / distance (one or two laps), cumulative delta, friction circle (G-G),
 * progression (best lap per session). Geometry comes from ./paths (pure, tested).
 *
 * Motion (UI thread, Reduce Motion aware, see design/motion): lines draw in on first display
 * (Skia `end`), a data change (lap switch) cross-fades the old lines into the new ones, dots
 * fade in. Under Reduce Motion lines appear whole and fade in.
 */
import { useState, type ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Canvas, Circle, Group, Line, Path, vec } from '@shopify/react-native-skia';
import { interpolate, useDerivedValue } from 'react-native-reanimated';

import { useTranslation } from 'react-i18next';

import {
  formatLocaleNumber,
  Text,
  useCrossfadeLayers,
  useDrawIn,
  useLayerOpacity,
  useTheme,
  withAlpha,
  type DrawIn,
  type Layer,
} from '@/design';

import {
  circlePath,
  dataKey,
  decimate,
  domainOf,
  linePath,
  scaler,
  type Box,
  type Domain,
  type XY,
} from './paths';

const PAD = 8;

function Frame({
  height,
  label,
  testID,
  children,
  footer,
}: {
  height: number;
  label: string;
  testID?: string;
  children: (w: number) => ReactNode;
  footer?: ReactNode;
}) {
  const [w, setW] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width));
  return (
    <View
      onLayout={onLayout}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      testID={testID}
    >
      <View style={{ height }}>{w > 0 ? children(w) : null}</View>
      {footer}
    </View>
  );
}

export interface ChartSeries {
  points: readonly XY[];
  color: string;
  width?: number;
  /** Colours the line by its own y value (speed): slow → fast over the chart's y range. */
  speedScale?: readonly string[];
}

/** Splits a line into runs of one colour, by bucket of y over [y0, y1]; runs share their joints. */
export function colorRuns(
  points: readonly XY[],
  y0: number,
  y1: number,
  scale: readonly string[],
): { points: XY[]; color: string }[] {
  const span = y1 - y0 || 1;
  const bucket = (y: number) =>
    Math.max(0, Math.min(scale.length - 1, Math.floor(((y - y0) / span) * scale.length)));
  const runs: { points: XY[]; color: string }[] = [];
  let cur: { points: XY[]; color: string } | null = null;
  let curBucket = -1;
  points.forEach((p, i) => {
    const b = bucket(p.y);
    if (!cur || b !== curBucket) {
      const start: XY[] = i > 0 && cur ? [points[i - 1]!] : [];
      cur = { points: start, color: scale[b]! };
      runs.push(cur);
      curBucket = b;
    }
    cur.points.push(p);
  });
  return runs.filter((r) => r.points.length > 1);
}

interface LineData {
  pts: XY[][];
  d: Domain;
  series: readonly ChartSeries[];
}

/** One version of the lines: draws in (first) or fades in, fades out when replaced. */
function LineLayer({
  layer,
  box,
  draw,
  onExited,
}: {
  layer: Layer<LineData>;
  box: Box;
  draw: DrawIn;
  onExited: (key: string) => void;
}) {
  const fade = useLayerOpacity(layer, onExited);
  const first = layer.first;
  const opacity = useDerivedValue(() => fade.get() * (first ? draw.opacity.get() : 1));
  const { pts, d, series } = layer.item;
  return (
    <Group opacity={opacity}>
      {pts.flatMap((p, i) => {
        const sc = series[i]!.speedScale;
        const runs = sc ? colorRuns(p, d.y0, d.y1, sc) : [{ points: p, color: series[i]!.color }];
        return runs.map((r, j) => (
          <Path
            key={`${i}-${j}`}
            path={linePath(r.points, d, box)}
            color={r.color}
            style="stroke"
            strokeWidth={series[i]!.width ?? 2}
            strokeJoin="round"
            strokeCap="round"
            start={0}
            end={first ? draw.end : 1}
          />
        ));
      })}
    </Group>
  );
}

function LineCanvas({
  data,
  dataId,
  w,
  height,
  zeroLine,
}: {
  data: LineData;
  dataId: string;
  w: number;
  height: number;
  zeroLine?: boolean;
}) {
  const theme = useTheme();
  const draw = useDrawIn();
  const { layers, remove } = useCrossfadeLayers(data, dataId);
  const box = { w, h: height, pad: PAD };
  const s = scaler(data.d, box);
  return (
    <Canvas style={{ width: w, height }}>
      {zeroLine ? (
        <Line
          p1={vec(PAD, s.y(0))}
          p2={vec(w - PAD, s.y(0))}
          color={theme.colors.border}
          strokeWidth={1}
        />
      ) : null}
      {layers.map((l) => (
        <LineLayer key={l.key} layer={l} box={box} draw={draw} onExited={remove} />
      ))}
    </Canvas>
  );
}

/** Generic line chart; `zeroLine` draws y = 0 (delta charts). */
export function LineChart({
  series,
  height = 180,
  label,
  zeroLine,
  yZero,
  minLabel,
  maxLabel,
  testID,
}: {
  series: readonly ChartSeries[];
  height?: number;
  label: string;
  zeroLine?: boolean;
  yZero?: boolean;
  minLabel?: (v: number) => string;
  maxLabel?: (v: number) => string;
  testID?: string;
}) {
  const pts = series.map((s) => decimate(s.points));
  const d = domainOf(pts, { yZero });
  const dataId = dataKey(
    pts,
    series.map((s) => s.color),
  );
  return (
    <Frame
      height={height}
      label={label}
      testID={testID}
      footer={
        minLabel || maxLabel ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text variant="caption" color="textDim" tabular>
              {minLabel ? minLabel(d.y0) : ''}
            </Text>
            <Text variant="caption" color="textDim" tabular>
              {maxLabel ? maxLabel(d.y1) : ''}
            </Text>
          </View>
        ) : null
      }
    >
      {(w) => (
        <LineCanvas
          data={{ pts, d, series }}
          dataId={dataId}
          w={w}
          height={height}
          zeroLine={zeroLine}
        />
      )}
    </Frame>
  );
}

/** Dots of the friction circle; a new data set (lap switch) fades in. */
function FrictionDots({
  dots,
  c,
  k,
  color,
}: {
  dots: readonly { latG: number; lonG: number }[];
  c: number;
  k: number;
  color: string;
}) {
  const draw = useDrawIn();
  const opacity = useDerivedValue(() => draw.end.get() * draw.opacity.get());
  return (
    <Group opacity={opacity}>
      {dots.map((p, i) =>
        Number.isFinite(p.latG) && Number.isFinite(p.lonG) ? (
          <Circle key={i} cx={c + p.latG * k} cy={c - p.lonG * k} r={1.6} color={color} />
        ) : null,
      )}
    </Group>
  );
}

/** Friction circle: lateral G on x, longitudinal G on y, rings every 0.5 G. */
export function FrictionCircle({
  points,
  size = 220,
  label,
  testID,
}: {
  points: readonly { latG: number; lonG: number }[];
  size?: number;
  label: string;
  testID?: string;
}) {
  const { i18n } = useTranslation();
  const theme = useTheme();
  const maxG = Math.max(
    1,
    ...points.map((p) => Math.hypot(p.latG, p.lonG)).filter((v) => Number.isFinite(v) && v < 4),
  );
  const rMax = Math.ceil(maxG * 2) / 2;
  const c = size / 2;
  const k = (c - PAD) / rMax;
  const rings: number[] = [];
  for (let g = 0.5; g <= rMax + 1e-9; g += 0.5) rings.push(g);
  const dots = decimate(points, 1500);
  const dotsId = dataKey([dots.map((p) => ({ x: p.latG, y: p.lonG }))]);
  return (
    <View style={{ alignItems: 'center' }}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        testID={testID}
        style={{ width: size, height: size }}
      >
        <Canvas style={{ width: size, height: size }}>
          {rings.map((g) => (
            <Path
              key={g}
              path={circlePath(c, c, g * k)}
              color={theme.colors.border}
              style="stroke"
              strokeWidth={1}
            />
          ))}
          <Line p1={vec(PAD, c)} p2={vec(size - PAD, c)} color={theme.colors.border} />
          <Line p1={vec(c, PAD)} p2={vec(c, size - PAD)} color={theme.colors.border} />
          <FrictionDots
            key={dotsId}
            dots={dots}
            c={c}
            k={k}
            color={withAlpha(theme.colors.accent, 0.55)}
          />
        </Canvas>
      </View>
      <Text variant="caption" color="textDim" tabular>
        {`${formatLocaleNumber(rMax, 1, i18n.language)} G`}
      </Text>
    </View>
  );
}

function ProgressCanvas({
  values,
  w,
  height,
}: {
  values: readonly number[];
  w: number;
  height: number;
}) {
  const theme = useTheme();
  const draw = useDrawIn();
  // dots appear once the line has reached them (last 40 % of the drawing)
  const dotsOpacity = useDerivedValue(
    () => interpolate(draw.end.get(), [0.6, 1], [0, 1], 'clamp') * draw.opacity.get(),
  );
  const pts = values.map((y, x) => ({ x, y }));
  const d = domainOf([pts]);
  const best = Math.min(...values);
  const box = { w, h: height, pad: PAD * 2 };
  const s = scaler(d, box);
  return (
    <Canvas style={{ width: w, height }}>
      <Group opacity={draw.opacity}>
        <Path
          path={linePath(pts, d, box)}
          color={theme.colors.accent}
          style="stroke"
          strokeWidth={2}
          start={0}
          end={draw.end}
        />
      </Group>
      <Group opacity={dotsOpacity}>
        {pts.map((p) => (
          <Circle
            key={p.x}
            cx={s.x(p.x)}
            cy={s.y(p.y)}
            r={p.y === best ? 6 : 4}
            color={p.y === best ? theme.colors.personalBest : theme.colors.accent}
          />
        ))}
      </Group>
    </Canvas>
  );
}

/** Dots + line, x = index (sessions in time order), y = best lap. */
export function ProgressChart({
  values,
  height = 160,
  label,
  testID,
}: {
  values: readonly number[];
  height?: number;
  label: string;
  testID?: string;
}) {
  return (
    <Frame height={height} label={label} testID={testID}>
      {(w) => <ProgressCanvas values={values} w={w} height={height} />}
    </Frame>
  );
}
