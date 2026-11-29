import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useTheme } from '../theme';
import { IconButton } from './IconButton';
import { Text } from './Text';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  testID?: string;
}

/** Simple bottom sheet: slides up, backdrop and close button dismiss it, Android back too. */
export function Sheet({ visible, onClose, title, children, testID }: SheetProps) {
  const { colors, radius, space, durations } = useTheme();
  const { t } = useTranslation('common');
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const y = useSharedValue(visible ? 0 : height);

  // Mount before sliding in (adjusting state during render, React docs pattern).
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    const duration = reduced ? 0 : durations.base;
    if (visible) {
      y.value = withTiming(0, { duration, easing: Easing.out(Easing.cubic) });
    } else {
      y.value = withTiming(height, { duration, easing: Easing.in(Easing.cubic) }, (done) => {
        'worklet';
        if (done) scheduleOnRN(setMounted, false);
      });
    }
  }, [visible, height, reduced, durations.base, y]);

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, y.value / height) }));

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      testID={testID}
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, backdropStyle]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel={t('actions.close')}
          onPress={onClose}
        />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        style={[
          styles.sheet,
          {
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.lg,
            borderTopRightRadius: radius.lg,
            paddingBottom: Math.max(insets.bottom, space(4)),
            maxHeight: height * 0.9,
          },
          sheetStyle,
        ]}
      >
        <View style={[styles.grabber, { backgroundColor: colors.border }]} />
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingLeft: space(4),
            paddingRight: space(1),
          }}
        >
          <View style={{ flex: 1 }}>
            {title ? (
              <Text variant="headline" accessibilityRole="header">
                {title}
              </Text>
            ) : null}
          </View>
          <IconButton icon="close" accessibilityLabel={t('actions.close')} onPress={onClose} />
        </View>
        <View style={{ paddingHorizontal: space(4) }}>{children}</View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginTop: 8 },
});
