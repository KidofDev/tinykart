import { View, type StyleProp, type ViewStyle } from 'react-native';

import { AnimatedNumber } from '../motion/AnimatedNumber';
import { useTheme } from '../theme';
import type { NumericVariant } from '../tokens';
import { DeltaBadge } from './DeltaBadge';
import { NumericText, spokenNumber } from './NumericText';
import { Text, type TextColor } from './Text';

export interface MetricProps {
  label: string;
  /** Formatted value. */
  value: string;
  unit?: string;
  /**
   * Rolls the figure to `roll.value` (formatted by `roll.format`) instead of showing `value`
   * as is. `value` stays the spoken text. Not for the Live screen.
   */
  roll?: { value: number | null; format: (n: number) => string };
  /** Optional delta (ms, negative = faster) shown under the value. */
  deltaMs?: number | null;
  size?: 'S' | 'M' | 'L';
  color?: TextColor;
  align?: 'left' | 'center' | 'right';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const VARIANT: Record<NonNullable<MetricProps['size']>, NumericVariant> = {
  S: 'numericS',
  M: 'numericM',
  L: 'numericL',
};

/** Label + big tabular value + unit (+ delta). Read as one sentence by screen readers. */
export function Metric({
  label,
  value,
  unit,
  roll,
  deltaMs,
  size = 'M',
  color = 'text',
  align = 'left',
  style,
  testID,
}: MetricProps) {
  const { space } = useTheme();
  const items = align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start';
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${spokenNumber(value)}${unit ? ` ${unit}` : ''}`}
      testID={testID}
      style={[{ alignItems: items, gap: space(0.5) }, style]}
    >
      <Text variant="label" color="textDim" numberOfLines={1}>
        {label}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space(1) }}>
        {roll ? (
          <AnimatedNumber
            value={roll.value}
            format={roll.format}
            variant={VARIANT[size]}
            color={color}
          />
        ) : (
          <NumericText value={value} variant={VARIANT[size]} color={color} />
        )}
        {unit ? (
          <Text variant={size === 'S' ? 'caption' : 'bodyStrong'} color="textDim">
            {unit}
          </Text>
        ) : null}
      </View>
      {deltaMs !== undefined ? <DeltaBadge deltaMs={deltaMs} size="sm" /> : null}
    </View>
  );
}
