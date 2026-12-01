import { View } from 'react-native';

import { Text, useTheme } from '@/design';

/**
 * Legend of the speed colours: the steps of `speedScale` between the slowest and the fastest value
 * of the chart or map (`minText` … `maxText`). Steps are flat blocks, no gradient.
 */
export function SpeedScaleLegend({
  scale,
  minText,
  maxText,
  testID,
}: {
  scale: readonly string[];
  minText: string;
  maxText: string;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${minText} → ${maxText}`}
      testID={testID}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space(2) }}
    >
      <Text variant="caption" color="textDim" tabular>
        {minText}
      </Text>
      <View style={{ flex: 1, flexDirection: 'row', gap: 2 }}>
        {scale.map((c, i) => (
          <View
            key={i}
            style={{ flex: 1, height: 6, borderRadius: theme.radius.xs, backgroundColor: c }}
          />
        ))}
      </View>
      <Text variant="caption" color="textDim" tabular>
        {maxText}
      </Text>
    </View>
  );
}
