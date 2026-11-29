import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useTheme } from '../theme';
import { NumericText } from './NumericText';

export interface BatteryIndicatorProps {
  /** 0..100, null when unknown. */
  pct: number | null | undefined;
  charging?: boolean;
  showPercent?: boolean;
  /** Icon width in pt (height = width / 2). */
  size?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Battery level of the KartBox. Warning under 30 %, danger under 15 %. */
export function BatteryIndicator({
  pct,
  charging = false,
  showPercent = true,
  size = 28,
  style,
  testID,
}: BatteryIndicatorProps) {
  const { colors, space } = useTheme();
  const { t } = useTranslation('common');
  const known = pct != null && Number.isFinite(pct);
  const level = known ? Math.max(0, Math.min(100, Math.round(pct))) : 0;
  const fill = !known
    ? colors.textFaint
    : charging
      ? colors.accent
      : level < 15
        ? colors.danger
        : level < 30
          ? colors.warning
          : colors.text;
  const label = !known
    ? t('battery.unknown')
    : charging
      ? t('battery.labelCharging', { pct: level })
      : t('battery.label', { pct: level });
  // 28 × 14 viewBox, body 24 wide.
  const inner = (20 * level) / 100;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      testID={testID}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: space(1) }, style]}
    >
      <Svg width={size} height={size / 2} viewBox="0 0 28 14">
        <Rect
          x={1}
          y={1}
          width={23}
          height={12}
          rx={3}
          stroke={colors.textDim}
          strokeWidth={1.5}
          fill="none"
        />
        <Rect x={25.5} y={4.5} width={2} height={5} rx={1} fill={colors.textDim} />
        {known ? (
          <Rect x={3} y={3} width={Math.max(inner, 1)} height={8} rx={1.5} fill={fill} />
        ) : null}
        {charging ? (
          <Path
            d="M13.5 2.5l-4 5h3.2l-1.2 4 4-5h-3.2z"
            fill={colors.bg}
            stroke={colors.bg}
            strokeWidth={0.5}
          />
        ) : null}
      </Svg>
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
