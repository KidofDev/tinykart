/**
 * Track map: MapLibre with the OpenFreeMap style (no key) when map tiles are enabled,
 * otherwise — or if the style fails to load (offline) — an SVG trace on a plain background.
 * Both variants support taps (track editor).
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { useTranslation } from 'react-i18next';

import type { LatLon } from '@chrono/timing-core';

import {
  Text,
  useCrossfadeLayers,
  useDrawIn,
  useLayerOpacity,
  useTheme,
  type DrawIn,
  type Layer as MotionLayer,
} from '@/design';
import { MAP_ATTRIBUTION, MAP_STYLE_URL } from '@/features/common/constants';
import { useSettingsStore } from '@/stores/settings';

import {
  boundsOf,
  fitProjection,
  linesKey,
  polylineLength,
  toFeatureCollection,
  type Fit,
  type MapLine,
} from './geo';

export interface MapDot {
  p: LatLon;
  color: string;
}

export interface TrackMapProps {
  lines: readonly MapLine[];
  /** points used to frame the view (defaults to every line point) */
  fitPoints?: readonly LatLon[];
  dots?: readonly MapDot[];
  height?: number;
  onPress?: (p: LatLon) => void;
  label: string;
  testID?: string;
  /** force the offline SVG variant */
  offline?: boolean;
}

export function TrackMap(props: TrackMapProps) {
  const tiles = useSettingsStore((s) => s.settings.mapTiles);
  const [failed, setFailed] = useState(false);
  if (!tiles || failed || props.offline) return <SvgTrackMap {...props} />;
  return <TileTrackMap {...props} onFail={() => setFailed(true)} />;
}

function TileTrackMap({
  lines,
  fitPoints,
  dots = [],
  height = 260,
  onPress,
  label,
  testID,
  onFail,
}: TrackMapProps & { onFail: () => void }) {
  const theme = useTheme();
  const all = fitPoints ?? lines.flatMap((l) => l.points);
  const bounds = boundsOf(all);
  const dotsFc = {
    type: 'FeatureCollection' as const,
    features: dots.map((d, i) => ({
      type: 'Feature' as const,
      id: i,
      properties: { color: d.color },
      geometry: { type: 'Point' as const, coordinates: [d.p.lon, d.p.lat] },
    })),
  };
  return (
    <View
      style={{ height, borderRadius: theme.radius.md, overflow: 'hidden' }}
      accessible={!onPress}
      accessibilityLabel={label}
      testID={testID}
    >
      <Map
        style={{ flex: 1 }}
        mapStyle={MAP_STYLE_URL}
        attribution
        logo={false}
        compass={false}
        touchRotate={false}
        touchPitch={false}
        onDidFailLoadingMap={onFail}
        onPress={
          onPress
            ? (e) => {
                const [lon, lat] = e.nativeEvent.lngLat;
                onPress({ lat, lon });
              }
            : undefined
        }
      >
        {bounds ? (
          <Camera
            initialViewState={{ bounds, padding: { top: 24, right: 24, bottom: 24, left: 24 } }}
          />
        ) : null}
        <GeoJSONSource id="lines" data={toFeatureCollection(lines)}>
          <Layer
            type="line"
            id="lines-layer"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': ['get', 'color'], 'line-width': ['get', 'width'] }}
          />
        </GeoJSONSource>
        <GeoJSONSource id="dots" data={dotsFc}>
          <Layer
            type="circle"
            id="dots-layer"
            paint={{
              'circle-color': ['get', 'color'],
              'circle-radius': 6,
              'circle-stroke-color': theme.colors.surface,
              'circle-stroke-width': 2,
            }}
          />
        </GeoJSONSource>
      </Map>
    </View>
  );
}

const AnimatedPolyline = Animated.createAnimatedComponent(Polyline);

interface TraceData {
  lines: readonly MapLine[];
  dots: readonly MapDot[];
  fitPoints?: readonly LatLon[];
}

function fitOf({ lines, dots, fitPoints }: TraceData, w: number, h: number) {
  const all = fitPoints ?? lines.flatMap((l) => l.points);
  return fitProjection(all.length ? all : dots.map((d) => d.p), w || 1, h, 16);
}

/** One trace line drawn in by its dash offset (UI thread). */
function TraceLine({ line, fit, end }: { line: MapLine; fit: Fit; end: SharedValue<number> }) {
  const xy = line.points.map((p) => fit.toXY(p));
  const len = polylineLength(xy);
  // +1 px: the round caps never leave a dot at the start while hidden
  const dash = len + 1;
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: dash * (1 - end.get()) }));
  return (
    <AnimatedPolyline
      points={xy.map((p) => p.join(',')).join(' ')}
      stroke={line.color}
      strokeWidth={line.width ?? 4}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      strokeDasharray={len > 0 ? [dash, dash] : undefined}
      animatedProps={len > 0 ? animatedProps : undefined}
    />
  );
}

/**
 * One version of the drawing. The first one draws in (dots fade in once the line is there);
 * a new one (other lap) cross-fades over the previous one.
 */
function TraceLayer({
  layer,
  w,
  height,
  draw,
  onExited,
}: {
  layer: MotionLayer<TraceData>;
  w: number;
  height: number;
  draw: DrawIn;
  onExited: (key: string) => void;
}) {
  const theme = useTheme();
  const fade = useLayerOpacity(layer, onExited);
  const first = layer.first;
  const full = useSharedValue(1);
  const end = first ? draw.end : full;
  const layerStyle = useAnimatedStyle(() => ({
    opacity: fade.get() * (first ? draw.opacity.get() : 1),
  }));
  const dotsStyle = useAnimatedStyle(() => ({
    opacity: interpolate(end.get(), [0.7, 1], [0, 1], 'clamp'),
  }));
  const fit = fitOf(layer.item, w, height);
  return (
    <Animated.View
      pointerEvents="none"
      testID="track-trace-layer"
      style={[StyleSheet.absoluteFill, layerStyle]}
    >
      <Svg width={w} height={height} style={StyleSheet.absoluteFill}>
        {layer.item.lines.map((l, i) => (
          <TraceLine key={i} line={l} fit={fit} end={end} />
        ))}
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, dotsStyle]}>
        <Svg width={w} height={height}>
          {layer.item.dots.map((d, i) => {
            const [x, y] = fit.toXY(d.p);
            return (
              <Circle
                key={i}
                cx={x}
                cy={y}
                r={6}
                fill={d.color}
                stroke={theme.colors.surface}
                strokeWidth={2}
              />
            );
          })}
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

function AnimatedTrace({ data, w, height }: { data: TraceData; w: number; height: number }) {
  const draw = useDrawIn();
  const { layers, remove } = useCrossfadeLayers(data, linesKey(data.lines));
  return (
    <>
      {layers.map((l) => (
        <TraceLayer key={l.key} layer={l} w={w} height={height} draw={draw} onExited={remove} />
      ))}
    </>
  );
}

/** Static drawing (track editor: every tap changes the lines, nothing should move). */
function StaticTrace({ data, w, height }: { data: TraceData; w: number; height: number }) {
  const theme = useTheme();
  const fit = fitOf(data, w, height);
  return (
    <Svg width={w} height={height} pointerEvents="none">
      {data.lines.map((l, i) => (
        <Polyline
          key={i}
          points={l.points.map((p) => fit.toXY(p).join(',')).join(' ')}
          stroke={l.color}
          strokeWidth={l.width ?? 4}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ))}
      {data.dots.map((d, i) => {
        const [x, y] = fit.toXY(d.p);
        return (
          <Circle
            key={i}
            cx={x}
            cy={y}
            r={6}
            fill={d.color}
            stroke={theme.colors.surface}
            strokeWidth={2}
          />
        );
      })}
    </Svg>
  );
}

/**
 * Offline variant: the trace draws itself in when the session opens and cross-fades on a lap
 * change (UI thread; under Reduce Motion it fades in whole). Editable maps stay static.
 */
export function SvgTrackMap({
  lines,
  fitPoints,
  dots = [],
  height = 260,
  onPress,
  label,
  testID,
}: TrackMapProps) {
  const theme = useTheme();
  const { t } = useTranslation('tracks');
  const [w, setW] = useState(0);
  const data: TraceData = { lines, dots, fitPoints };
  const fit = fitOf(data, w, height);
  // Taps need a fixed extent: fitting on the placed points would make every new point land
  // next to the previous one (degenerate lines). Only an explicit `fitPoints` allows taps.
  const tappable = onPress != null && fitPoints != null && fitPoints.length > 0;
  const tap = (e: GestureResponderEvent) => {
    if (!tappable || !w) return;
    onPress(fit.toLatLon(e.nativeEvent.locationX, e.nativeEvent.locationY));
  };
  return (
    <View testID={testID}>
      <Pressable
        onPress={tappable ? tap : undefined}
        disabled={!tappable}
        accessibilityRole={tappable ? 'button' : 'image'}
        accessibilityLabel={label}
        onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}
        style={{
          height,
          borderRadius: theme.radius.md,
          backgroundColor: theme.colors.surfaceAlt,
          overflow: 'hidden',
        }}
      >
        {w > 0 ? (
          onPress ? (
            <StaticTrace data={data} w={w} height={height} />
          ) : (
            <AnimatedTrace data={data} w={w} height={height} />
          )
        ) : null}
      </Pressable>
      <Text variant="caption" color="textDim">
        {onPress && !tappable ? t('map.noExtent') : t('map.offline')}
      </Text>
    </View>
  );
}

export { MAP_ATTRIBUTION };
