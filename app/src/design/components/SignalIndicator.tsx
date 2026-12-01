import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { SignalQuality } from '@/services/contracts';

import { useTheme } from '../theme';
import { liveColors } from '../tokens';
import { NumericText } from './NumericText';
import { SegmentedGauge, signalGauge, SIGNAL_SEGMENTS } from './SegmentedGauge';

export interface SignalIndicatorProps {
  quality: SignalQuality;
  /** Update rate, shown next to the gauge when given. */
  hz?: number | null;
  /** Tick height in pt (default 16). */
  size?: number;
  /** Raw colour for inactive ticks and text (Live screen). */
  onDark?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * GPS signal: a 5-tick segmented gauge (good 5, fair 3, poor 1, none 0) + rate. The lit count
 * carries the meaning, the colour only reinforces it.
 */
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
  const g = signalGauge(quality);
  const q = t(`signal.${quality}`);
  const label =
    hz != null && quality !== 'none'
      ? t('signal.labelRate', { quality: q, hz: Math.round(hz) })
      : t('signal.label', { quality: q });
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      testID={testID}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: space(1.5) }, style]}
    >
      <SegmentedGauge
        value={g.value}
        tone={g.tone}
        segments={SIGNAL_SEGMENTS}
        height={size}
        tickWidth={Math.max(4, Math.round(size / 2.5))}
        onDark={onDark}
        accessibilityLabel={label}
        testID={testID ? `${testID}-gauge` : undefined}
      />
      {hz != null && quality !== 'none' ? (
        <NumericText
          value={`${Math.round(hz)} Hz`}
          variant="numericS"
          fontSize={Math.max(13, size)}
          rawColor={onDark ? liveColors.text : colors.textDim}
          accessibilityLabel={label}
        />
      ) : null}
    </View>
  );
}
