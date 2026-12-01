import { useEffect } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { haptic } from '../haptics';
import { useTheme } from '../theme';
import { HIT } from '../tokens';
import { Text } from './Text';

export interface ToggleProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  /** Visible label (left). Without it, pass `accessibilityLabel`. */
  label?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  haptics?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const W = 52;
const H = 32;
const KNOB = 24;

/** On/off switch, announced as a switch with its checked state. */
export function Toggle({
  value,
  onValueChange,
  label,
  accessibilityLabel,
  disabled = false,
  haptics = true,
  style,
  testID,
}: ToggleProps) {
  const { colors, space, durations } = useTheme();
  const reduced = useReducedMotion();
  const p = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    p.value = withTiming(value ? 1 : 0, { duration: reduced ? 0 : durations.fast });
  }, [value, reduced, durations.fast, p]);

  // off: surface + textFaint outline and knob; on: accent track and onAccent knob
  const track = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(p.value, [0, 1], [colors.surface, colors.accent]),
    borderColor: interpolateColor(p.value, [0, 1], [colors.textFaint, colors.accent]),
  }));
  const knob = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(p.value, [0, 1], [colors.textFaint, colors.onAccent]),
    transform: [{ translateX: p.value * (W - 2 - 6 - KNOB) }],
  }));

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      testID={testID}
      onPress={() => {
        if (haptics) haptic('toggle');
        onValueChange(!value);
      }}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: space(3),
          minHeight: HIT,
          minWidth: HIT,
          opacity: disabled ? 0.4 : 1,
        },
        style,
      ]}
    >
      {label ? (
        <View style={{ flex: 1 }}>
          <Text variant="body">{label}</Text>
        </View>
      ) : null}
      <Animated.View
        style={[
          {
            width: W,
            height: H,
            borderRadius: H / 2,
            borderWidth: 1,
            padding: 3,
            justifyContent: 'center',
          },
          track,
        ]}
      >
        <Animated.View
          style={[
            {
              width: KNOB,
              height: KNOB,
              borderRadius: KNOB / 2,
            },
            knob,
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}
