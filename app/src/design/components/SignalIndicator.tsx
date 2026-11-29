import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { SignalQuality } from '@/services/contracts';

import { useTheme } from '../theme';
import { NumericText } from './NumericText';

export interface SignalIndicatorProps {
  quality: SignalQuality;
  /** Update rate, shown next to the bars when given. */
  hz?: number | null;
  /** Bar height in pt (default 16). */
  size?: number;
  /** Raw colour for inactive bars and text (Live screen). */
  onDark?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const LEVEL: Record<SignalQuality, number> = { none: 0, poor: 1, fair: 2, good: 3 };

/** 3 ascending bars + rate. Filled-bar count carries the meaning, colour only reinforces it. */
export function SignalIndicator({
  quality,
  hz,
  size = 16,
  onDark = false,
  style,
  testID,
}: SignalIndicatorProps) {
  const { colors, space } = useTheme();
  const { t } = useTranslation('common');
  const level = LEVEL[quality];
  const active =
    quality === 'good'
      ? colors.signalGood
      : quality === 'fair'
        ? colors.signalFair
        : quality === 'poor'
          ? colors.signalPoor
          : colors.textFaint;
  const inactive = onDark ? 'rgba(255,255,255,0.25)' : colors.border;
  const q = t(`signal.${quality}`);
  const label =
    hz != null && quality !== 'none'
      ? t('signal.labelRate', { quality: q, hz: Math.round(hz) })
      : t('signal.label', { quality: q });
  const barW = Math.max(3, Math.round(size / 4));
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      testID={testID}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: space(1.5) }, style]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: size }}>
        {[1, 2, 3].map((i) => (
          <View
            key={i}
            testID={testID ? `${testID}-bar-${i}` : undefined}
            style={{
              width: barW,
              height: (size * (i + 1)) / 4,
              borderRadius: 1.5,
              backgroundColor: i <= level ? active : inactive,
            }}
          />
        ))}
      </View>
      {hz != null && quality !== 'none' ? (
        <NumericText
          value={`${Math.round(hz)} Hz`}
          variant="numericS"
          fontSize={Math.max(13, size)}
          rawColor={onDark ? '#FFFFFF' : colors.textDim}
          accessibilityLabel={label}
        />
      ) : null}
    </View>
  );
}
