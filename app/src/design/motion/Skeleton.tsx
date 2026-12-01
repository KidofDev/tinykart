import { useEffect, useState } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '../theme';
import { useMotion } from './useMotion';

/** One shimmer sweep (ms). */
export const SHIMMER_MS = 1200;

export interface SkeletonProps {
  width?: number | `${number}%`;
  height: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Loading placeholder block with the shape of the content to come. A light band sweeps across
 * it on the UI thread; under Reduce Motion it stays still (flat `surfaceAlt`). Hidden from screen
 * readers: announce loading once on the container instead (`accessibilityState={{ busy }}`).
 */
export function Skeleton({ width, height, radius, style, testID }: SkeletonProps) {
  const theme = useTheme();
  const { reduced } = useMotion();
  const [w, setW] = useState(0);
  const p = useSharedValue(0);

  useEffect(() => {
    if (reduced) return;
    p.set(withRepeat(withTiming(1, { duration: SHIMMER_MS, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(p);
  }, [p, reduced]);

  const band = useAnimatedStyle(() => ({
    transform: [{ translateX: (p.get() * 2 - 1) * w }],
  }));

  return (
    <Animated.View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}
      onLayout={reduced ? undefined : (e) => setW(e.nativeEvent.layout.width)}
      style={[
        {
          width: width ?? '100%',
          height,
          borderRadius: radius ?? theme.radius.md,
          backgroundColor: theme.colors.surfaceAlt,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {!reduced && w > 0 ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, band]}>
          <LinearGradient
            colors={['transparent', theme.colors.pressed, 'transparent']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}
