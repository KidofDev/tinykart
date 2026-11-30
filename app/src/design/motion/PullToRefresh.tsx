import { useEffect, type ReactNode } from 'react';
import {
  Platform,
  RefreshControl,
  StyleSheet,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { useTheme } from '../theme';
import { useMotion } from './useMotion';

/** Pull distance (pt) at which a release refreshes (iOS native threshold is close to this). */
export const PULL_THRESHOLD = 64;
/** One turn of the chrono hand while refreshing (ms). */
export const SPIN_MS = 900;

export interface RefreshIndicatorProps {
  refreshing: boolean;
  /** 0 … 1+ pull progress (UI thread): the hand follows the finger before refreshing. */
  pull?: SharedValue<number>;
  size?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Small stopwatch whose hand follows the pull, then sweeps while refreshing (UI thread).
 * Under Reduce Motion the hand stays still and the dial breathes instead. Decorative: the
 * native refresh control carries the accessibility.
 */
export function RefreshIndicator({
  refreshing,
  pull,
  size = 28,
  style,
  testID = 'refresh-indicator',
}: RefreshIndicatorProps) {
  const { colors } = useTheme();
  const { reduced } = useMotion();
  const spin = useSharedValue(0);
  const fallbackPull = useSharedValue(0);
  const pulled = pull ?? fallbackPull;

  useEffect(() => {
    if (refreshing) {
      spin.set(0);
      spin.set(
        withRepeat(
          withTiming(1, {
            duration: reduced ? SPIN_MS * 2 : SPIN_MS,
            easing: reduced ? Easing.inOut(Easing.quad) : Easing.linear,
          }),
          -1,
          reduced,
        ),
      );
    } else {
      cancelAnimation(spin);
      spin.set(0);
    }
    return () => cancelAnimation(spin);
  }, [refreshing, reduced, spin]);

  const hand = useAnimatedStyle(() => {
    const turns = reduced ? 0 : refreshing ? spin.get() : Math.min(1, pulled.get()) * 0.9;
    return { transform: [{ rotate: `${turns * 360}deg` }] };
  });
  const dial = useAnimatedStyle(() => ({
    opacity: refreshing
      ? reduced
        ? 1 - 0.5 * spin.get()
        : 1
      : interpolate(pulled.get(), [0, 0.35, 1], [0, 0.6, 1], 'clamp'),
  }));

  const stroke = Math.max(2, Math.round(size / 12));
  return (
    <Animated.View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[{ width: size, height: size + stroke * 2, alignItems: 'center' }, dial, style]}
    >
      {/* crown */}
      <View
        style={{
          width: size / 4,
          height: stroke * 1.5,
          borderRadius: stroke,
          backgroundColor: colors.accent,
        }}
      />
      <View
        style={{
          width: size,
          height: size,
          marginTop: stroke / 2,
          borderRadius: size / 2,
          borderWidth: stroke,
          borderColor: colors.accent,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Animated.View
          testID={`${testID}-hand`}
          style={[{ width: stroke, height: size - stroke * 2 }, hand]}
        >
          <View
            style={{
              width: stroke,
              height: (size - stroke * 2) / 2 - stroke,
              marginTop: stroke,
              borderRadius: stroke,
              backgroundColor: colors.text,
            }}
          />
        </Animated.View>
      </View>
    </Animated.View>
  );
}

export interface PullToRefreshProps extends Omit<ScrollViewProps, 'refreshControl' | 'onScroll'> {
  refreshing: boolean;
  onRefresh: () => void;
  children: ReactNode;
}

/**
 * ScrollView with pull-to-refresh and the chrono indicator. iOS: the native spinner is hidden
 * and the chrono, revealed by the pull, follows the finger then spins. Android has no
 * overscroll to reveal, so the native control stays (accent colours) and the chrono is not
 * duplicated.
 */
export function PullToRefresh({
  refreshing,
  onRefresh,
  children,
  style,
  testID,
  ...rest
}: PullToRefreshProps) {
  const { colors, space } = useTheme();
  const ios = Platform.OS === 'ios';
  const pull = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    pull.set(Math.max(0, -e.contentOffset.y) / PULL_THRESHOLD);
  });

  return (
    <View style={[styles.root, style]} testID={testID}>
      {ios ? (
        <View pointerEvents="none" style={[styles.header, { paddingTop: space(4) }]}>
          <RefreshIndicator refreshing={refreshing} pull={pull} />
        </View>
      ) : null}
      <Animated.ScrollView
        {...rest}
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={ios ? 'transparent' : colors.accent}
            colors={[colors.accent]}
            progressBackgroundColor={colors.surface}
          />
        }
      >
        {children}
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
});
