import { View, type StyleProp, type ViewStyle } from 'react-native';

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
        <NumericText value={value} variant={VARIANT[size]} color={color} />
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
