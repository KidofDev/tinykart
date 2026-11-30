import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { haptic } from '../haptics';
import { useTheme } from '../theme';
import { HIT } from '../tokens';
import { Text } from './Text';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  accessibilityLabel?: string;
}

export interface SegmentedProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Group name for screen readers. */
  accessibilityLabel?: string;
  haptics?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Group id; each option gets `${testID}-${option.value}`. */
  testID?: string;
}

/** 2–4 mutually exclusive choices (theme, units, chart mode…). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  haptics = true,
  style,
  testID,
}: SegmentedProps<T>) {
  const { colors, radius, space } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={[
        {
          flexDirection: 'row',
          padding: 2,
          gap: 2,
          borderRadius: radius.md,
          backgroundColor: colors.surfaceAlt,
        },
        style,
      ]}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityLabel={o.accessibilityLabel ?? o.label}
            accessibilityState={{ checked: selected, selected }}
            testID={testID ? `${testID}-${o.value}` : undefined}
            onPress={() => {
              if (selected) return;
              if (haptics) haptic('select');
              onChange(o.value);
            }}
            style={{
              flex: 1,
              minHeight: HIT,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: space(2),
              borderRadius: radius.md - 2,
              backgroundColor: selected ? colors.surface : 'transparent',
              borderWidth: 1,
              borderColor: selected ? colors.border : 'transparent',
            }}
          >
            <Text variant="caption" color={selected ? 'text' : 'textDim'} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
