/**
 * Track map: MapLibre with the OpenFreeMap style (no key) when map tiles are enabled,
 * otherwise — or if the style fails to load (offline) — an SVG trace on a plain background.
 * Both variants support taps (track editor).
 */
import { useState } from 'react';
import { Pressable, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { useTranslation } from 'react-i18next';

import type { LatLon } from '@chrono/timing-core';

import { Text, useTheme } from '@/design';
import { MAP_ATTRIBUTION, MAP_STYLE_URL } from '@/features/common/constants';
import { useSettingsStore } from '@/stores/settings';

import { boundsOf, fitProjection, toFeatureCollection, type MapLine } from './geo';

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
  const all = fitPoints ?? lines.flatMap((l) => l.points);
  const fit = fitProjection(all.length ? all : dots.map((d) => d.p), w || 1, height, 16);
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
          <Svg width={w} height={height} pointerEvents="none">
            {lines.map((l, i) => (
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
            {dots.map((d, i) => {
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
        ) : null}
      </Pressable>
      <Text variant="caption" color="textDim">
        {onPress && !tappable ? t('map.noExtent') : t('map.offline')}
      </Text>
    </View>
  );
}

export { MAP_ATTRIBUTION };
