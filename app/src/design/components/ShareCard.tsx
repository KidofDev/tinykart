import type { ComponentRef, Ref } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import { formatTime } from '../format';
import { darkColors, fontFamilies } from '../tokens';
import type { TraceInputPoint } from '../trace';
import { formatDate } from './ActivityCard';
import { Badge } from './Badge';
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

/** Story 9:16 (1080×1920) or square 1:1 (1080×1080). */
export type ShareFormat = 'story' | 'square';

/** Capture size (px) of each format. */
export const SHARE_CAPTURE: Record<ShareFormat, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
};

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
  /** `story` (default, 9:16) or `square` (1:1). */
  format?: ShareFormat;
  /** Shows the « Personal best » badge. */
  personalBest?: boolean;
  /** Logical width (pt); height = width × 16 / 9 (story) or width (square). */
  width?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Ref to capture with react-native-view-shot. */
  ref?: Ref<ComponentRef<typeof View>>;
}

/**
 * Render-only card for the share image (story 9:16 or square 1:1, always dark, flat background,
 * no gradient). The app captures it with react-native-view-shot at `SHARE_CAPTURE[format]`.
 */
export function ShareCard({
  trackName,
  date,
  bestLapMs,
  stats,
  trace,
  kicker,
  format = 'story',
  personalBest = false,
  width = 360,
  style,
  testID = 'share-card',
  ref,
}: ShareCardProps) {
  const { t, i18n } = useTranslation('common');
  const c = darkColors;
  const u = width / 360; // all sizes designed at 360 pt
  const square = format === 'square';
  const height = square ? width : (width * 16) / 9;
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
                height={traceSize * (square ? 0.5 : 0.62)}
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
            fontSize={(square ? 64 : 72) * u}
            color="personalBest"
            maxFontSizeMultiplier={1}
          />
          {personalBest ? (
            <Badge
              label={t('share.personalBest')}
              tone="best"
              glyph="▲"
              style={{ alignSelf: 'flex-start', marginTop: 8 * u }}
            />
          ) : null}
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
