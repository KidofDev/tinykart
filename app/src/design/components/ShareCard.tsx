import type { ComponentRef, Ref } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';

import { formatTime } from '../format';
import { darkColors, fontFamilies } from '../tokens';
import type { TraceInputPoint } from '../trace';
import { formatDate } from './ActivityCard';
import { BrandMark } from './BrandMark';
import { TraceThumbnail } from './TraceThumbnail';
import { ThemeProvider } from '../theme';
import { Text } from './Text';
import { NumericText } from './NumericText';

export interface ShareStat {
  label: string;
  value: string;
  unit?: string;
}

export interface ShareCardProps {
  trackName: string;
  /** Wall-clock date of the session. */
  date: number | Date;
  bestLapMs: number | null;
  /** Three secondary figures (laps, top speed, consistency…). */
  stats: readonly [ShareStat, ShareStat, ShareStat];
  /** Lap trace; coloured with the speed scale when points carry `speed`. */
  trace?: readonly TraceInputPoint[];
  /** Optional line above the track name (session name, kart…). */
  kicker?: string;
  /** Logical width (pt); height = width × 5 / 4. Capture at pixelRatio for 1080 px. */
  width?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Ref to capture with react-native-view-shot. */
  ref?: Ref<ComponentRef<typeof View>>;
}

/**
 * Render-only card for the share image (4:5, always dark). The app captures it with
 * react-native-view-shot: `captureRef(ref, { format: 'png', width: 1080, height: 1350 })`.
 */
export function ShareCard({
  trackName,
  date,
  bestLapMs,
  stats,
  trace,
  kicker,
  width = 360,
  style,
  testID = 'share-card',
  ref,
}: ShareCardProps) {
  const { t, i18n } = useTranslation('common');
  const c = darkColors;
  const u = width / 360; // all sizes designed at 360 pt
  const height = (width * 5) / 4;
  const traceSize = width - 48 * u;
  const hasSpeed = !!trace?.some((p) => p.speed != null);

  return (
    <ThemeProvider forceScheme="dark">
      <View
        ref={ref}
        collapsable={false}
        testID={testID}
        style={[{ width, height, backgroundColor: c.bg, overflow: 'hidden' }, style]}
      >
        <LinearGradient
          colors={[c.accentSoft, 'transparent']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.8, y: 0.6 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={{ flex: 1, padding: 24 * u }}>
          {kicker ? (
            <Text variant="label" color="accent" style={{ fontSize: 12 * u, lineHeight: 16 * u }}>
              {kicker}
            </Text>
          ) : null}
          <Text
            variant="display"
            numberOfLines={1}
            style={{ fontSize: 30 * u, lineHeight: 34 * u }}
            maxFontSizeMultiplier={1}
          >
            {trackName}
          </Text>
          <Text
            variant="caption"
            color="textDim"
            style={{ fontSize: 13 * u, lineHeight: 18 * u }}
            maxFontSizeMultiplier={1}
          >
            {formatDate(date, i18n.language)}
          </Text>

          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            {trace && trace.length > 1 ? (
              <TraceThumbnail
                points={trace}
                width={traceSize}
                height={traceSize * 0.62}
                strokeWidth={4 * u}
                colorBySpeed={hasSpeed}
                closed
              />
            ) : null}
          </View>

          <Text
            variant="label"
            color="textDim"
            style={{ fontSize: 12 * u, lineHeight: 16 * u }}
            maxFontSizeMultiplier={1}
          >
            {t('share.bestLap')}
          </Text>
          <NumericText
            value={formatTime(bestLapMs, 3)}
            variant="numericXL"
            fontSize={72 * u}
            color="personalBest"
            maxFontSizeMultiplier={1}
          />
          <View
            style={{
              flexDirection: 'row',
              marginTop: 12 * u,
              paddingTop: 12 * u,
              borderTopWidth: 1,
              borderTopColor: c.border,
            }}
          >
            {stats.map((s, i) => (
              <View key={i} style={{ flex: 1 }}>
                <Text
                  variant="label"
                  color="textDim"
                  style={{ fontSize: 11 * u, lineHeight: 14 * u }}
                  maxFontSizeMultiplier={1}
                >
                  {s.label}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 * u }}>
                  <NumericText
                    value={s.value}
                    variant="numericM"
                    fontSize={28 * u}
                    maxFontSizeMultiplier={1}
                  />
                  {s.unit ? (
                    <Text
                      variant="caption"
                      color="textDim"
                      style={{ fontSize: 12 * u }}
                      maxFontSizeMultiplier={1}
                    >
                      {s.unit}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              alignSelf: 'flex-end',
              gap: 6 * u,
              marginTop: 16 * u,
              opacity: 0.8,
            }}
          >
            <BrandMark size={14 * u} />
            <Text
              variant="caption"
              color="textDim"
              maxFontSizeMultiplier={1}
              style={{ fontSize: 11 * u, lineHeight: 14 * u, fontFamily: fontFamilies.textMedium }}
            >
              {t('share.brand')}
            </Text>
          </View>
        </View>
      </View>
    </ThemeProvider>
  );
}
