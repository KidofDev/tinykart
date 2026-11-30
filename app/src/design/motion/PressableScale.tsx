import { useState, type ReactNode } from 'react';
import {
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { haptic as fireHaptic, type HapticKind } from '../haptics';
import { useMotion } from './useMotion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Opacity of a pressed element under Reduce Motion (no scale then). */
export const REDUCED_PRESS_OPACITY = 0.75;

export interface PressableScaleProps extends Omit<PressableProps, 'style' | 'children'> {
  children: ReactNode;
  /** Static style, or a function of the pressed state (like `Pressable`). */
  style?: StyleProp<ViewStyle> | ((state: PressableStateCallbackType) => StyleProp<ViewStyle>);
  /** Scale while pressed (default 0.97). Use 0.98–0.99 for large surfaces. */
  scaleTo?: number;
  /** Haptic fired on press. */
  haptic?: HapticKind;
}

/**
 * Pressable that sinks slightly while pressed (snappy spring on the UI thread). Under Reduce
 * Motion there is no scale: the element dims instead.
 */
export function PressableScale({
  children,
  style,
  scaleTo = 0.97,
  haptic,
  onPressIn,
  onPressOut,
  onPress,
  ...rest
}: PressableScaleProps) {
  const { reduced, springs } = useMotion();
  const [pressed, setPressed] = useState(false);
  const p = useSharedValue(0);

  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - (1 - scaleTo) * p.get() }],
  }));

  const resolved = typeof style === 'function' ? style({ pressed }) : style;

  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e: GestureResponderEvent) => {
        setPressed(true);
        if (!reduced) p.set(withSpring(1, springs.snappy));
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        setPressed(false);
        if (!reduced) p.set(withSpring(0, springs.snappy));
        onPressOut?.(e);
      }}
      onPress={(e: GestureResponderEvent) => {
        if (haptic) fireHaptic(haptic);
        onPress?.(e);
      }}
      style={[resolved, animated, reduced && pressed ? { opacity: REDUCED_PRESS_OPACITY } : null]}
    >
      {children}
    </AnimatedPressable>
  );
}
