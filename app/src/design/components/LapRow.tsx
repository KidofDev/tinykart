/**
 * One line of the lap list (.design/GUIDE.md §5): number in `textDim`, time in `numericS`,
 * sector times, signed delta in its colour. Best lap: `accentSoft` fill + ★; selected lap:
 * 2 pt outline in `text` (never `accent`, which would read as « best »). 44 pt minimum.
 */
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { deltaTone, formatDeltaMs } from '../format';
import { useTheme } from '../theme';
import { HIT } from '../tokens';
import { Icon } from './Icon';
import { NumericText, spokenNumber } from './NumericText';
import { Text } from './Text';

export interface LapRowProps {
  n: number;
  /** Formatted lap time (« 0:42.318 »). */
  time: string;
  best?: boolean;
  selected?: boolean;
  invalid?: boolean;
  /** Short « invalid » label shown with the warning icon. */
  invalidLabel?: string;
  /** Delta to the reference lap, ms (negative = faster). Omitted: nothing shown. */
  deltaMs?: number | null;
  /** Sector times, each with an optional colour (best sector, slower sector…). */
  sectors?: readonly { text: string; color?: string }[];
  onPress?: () => void;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function LapRow({
  n,
  time,
  best = false,
  selected = false,
  invalid = false,
  invalidLabel,
  deltaMs,
  sectors,
  onPress,
  accessibilityLabel,
  style,
  testID,
}: LapRowProps) {
  const { colors, radius, space } = useTheme();
  // half of the displayed unit (10 ms): « +0.00 » is neutral, never a red arrow
  const tone = deltaTone(deltaMs, 5);
  const deltaColor =
    tone === 'faster' ? colors.faster : tone === 'slower' ? colors.slower : colors.textDim;
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel}
      disabled={!onPress}
      onPress={onPress}
      testID={testID}
      style={[
        {
          minHeight: HIT,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space(2),
          paddingHorizontal: space(3),
          paddingVertical: space(2),
          borderRadius: radius.sm,
          backgroundColor: best ? colors.accentSoft : 'transparent',
          borderWidth: 2,
          borderColor: selected ? colors.text : 'transparent',
        },
        style,
      ]}
    >
      <Text variant="label" color="textDim" tabular style={{ width: 28 }}>
        {String(n)}
      </Text>
      {best ? <Icon name="trophy" size={16} color="personalBest" /> : null}
      <NumericText value={time} variant="numericS" style={{ minWidth: 84 }} />
      <View style={{ flexDirection: 'row', flex: 1, gap: space(2), flexWrap: 'wrap' }}>
        {sectors?.map((s, k) => (
          <Text
            key={k}
            variant="caption"
            tabular
            style={{ color: s.color ?? colors.textDim }}
            testID={testID ? `${testID}-sector-${k + 1}` : undefined}
          >
            {s.text}
          </Text>
        ))}
      </View>
      {invalid ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1) }}>
          <Icon name="warning" size={16} color="warning" />
          {invalidLabel ? (
            <Text variant="caption" color="warning">
              {invalidLabel}
            </Text>
          ) : null}
        </View>
      ) : null}
      {deltaMs !== undefined ? (
        <NumericText
          value={`${tone === 'faster' ? '▲ ' : tone === 'slower' ? '▼ ' : ''}${formatDeltaMs(deltaMs)}`}
          variant="numericS"
          rawColor={deltaColor}
          accessibilityLabel={spokenNumber(formatDeltaMs(deltaMs))}
          testID={testID ? `${testID}-delta` : undefined}
        />
      ) : null}
    </Pressable>
  );
}
