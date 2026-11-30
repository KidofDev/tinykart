/**
 * Skia charts: speed / distance (one or two laps), cumulative delta, friction circle (G-G),
 * progression (best lap per session). Geometry comes from ./paths (pure, tested).
 */
import { useState, type ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Canvas, Circle, Line, Path, vec } from '@shopify/react-native-skia';

import { useTranslation } from 'react-i18next';

import { formatLocaleNumber, Text, useTheme, withAlpha } from '@/design';

import { circlePath, decimate, domainOf, linePath, scaler, type XY } from './paths';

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
  const theme = useTheme();
  const pts = series.map((s) => decimate(s.points));
  const d = domainOf(pts, { yZero });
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
      {(w) => {
        const box = { w, h: height, pad: PAD };
        const s = scaler(d, box);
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
            {pts.map((p, i) => (
              <Path
                key={i}
                path={linePath(p, d, box)}
                color={series[i]!.color}
                style="stroke"
                strokeWidth={series[i]!.width ?? 2}
                strokeJoin="round"
                strokeCap="round"
              />
            ))}
          </Canvas>
        );
      }}
    </Frame>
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
          {dots.map((p, i) =>
            Number.isFinite(p.latG) && Number.isFinite(p.lonG) ? (
              <Circle
                key={i}
                cx={c + p.latG * k}
                cy={c - p.lonG * k}
                r={1.6}
                color={withAlpha(theme.colors.accent, 0.55)}
              />
            ) : null,
          )}
        </Canvas>
      </View>
      <Text variant="caption" color="textDim" tabular>
        {`${formatLocaleNumber(rMax, 1, i18n.language)} G`}
      </Text>
    </View>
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
  const theme = useTheme();
  const pts = values.map((y, x) => ({ x, y }));
  const d = domainOf([pts]);
  const best = Math.min(...values);
  return (
    <Frame height={height} label={label} testID={testID}>
      {(w) => {
        const box = { w, h: height, pad: PAD * 2 };
        const s = scaler(d, box);
        return (
          <Canvas style={{ width: w, height }}>
            <Path
              path={linePath(pts, d, box)}
              color={theme.colors.accent}
              style="stroke"
              strokeWidth={2}
            />
            {pts.map((p) => (
              <Circle
                key={p.x}
                cx={s.x(p.x)}
                cy={s.y(p.y)}
                r={p.y === best ? 6 : 4}
                color={p.y === best ? theme.colors.personalBest : theme.colors.accent}
              />
            ))}
          </Canvas>
        );
      }}
    </Frame>
  );
}
