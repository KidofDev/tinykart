import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '../theme';
import { NumericText } from './NumericText';
import { batteryGauge, BATTERY_SEGMENTS, SegmentedGauge } from './SegmentedGauge';

export interface BatteryIndicatorProps {
  /** 0..100, null when unknown. */
  pct: number | null | undefined;
  charging?: boolean;
  showPercent?: boolean;
  /** Tick height in pt (default 14). */
  size?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Battery of the KartBox: an 8-tick segmented gauge. `danger` under 15 %, `warning` under 30 %,
 * `accent` while charging; the lit count carries the level.
 */
export function BatteryIndicator({
  pct,
  charging = false,
  showPercent = true,
  size = 14,
  style,
  testID,
}: BatteryIndicatorProps) {
  const { space } = useTheme();
  const { t } = useTranslation('common');
  const known = pct != null && Number.isFinite(pct);
  const level = known ? Math.max(0, Math.min(100, Math.round(pct))) : 0;
  const g = batteryGauge(pct, charging);
  const label = !known
    ? t('battery.unknown')
    : charging
      ? t('battery.labelCharging', { pct: level })
      : t('battery.label', { pct: level });
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      testID={testID}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: space(2) }, style]}
    >
      <SegmentedGauge
        value={g.value}
        tone={g.tone}
        segments={BATTERY_SEGMENTS}
        height={size}
        tickWidth={Math.max(4, Math.round(size / 2))}
        accessibilityLabel={label}
        testID={testID ? `${testID}-gauge` : undefined}
      />
      {showPercent && known ? (
        <NumericText
          value={`${level} %`}
          variant="numericS"
          fontSize={16}
          color="textDim"
          accessibilityLabel={label}
        />
      ) : null}
    </View>
  );
}
