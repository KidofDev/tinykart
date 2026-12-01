import { useMemo, type ReactNode } from 'react';
import {
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { motionSprings } from '../motion/tokens';
import { useSheetTransition } from '../motion/SheetTransition';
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

/** Drag on the handle beyond which a release closes the sheet (pt). */
const DRAG_CLOSE = 80;

/**
 * Bottom sheet: slides up (fades under Reduce Motion), dragging the handle down, the backdrop,
 * the close button and Android back dismiss it.
 */
export function Sheet({ visible, onClose, title, children, testID }: SheetProps) {
  const theme = useTheme();
  const { colors, radius, space } = theme;
  const { t } = useTranslation('common');
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { mounted, panelStyle, backdropStyle } = useSheetTransition(visible, height);
  const drag = useSharedValue(0);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_e, g) => drag.set(Math.max(0, g.dy)),
        onPanResponderRelease: (_e, g) => {
          drag.set(withSpring(0, motionSprings.snappy));
          if (g.dy > DRAG_CLOSE || g.vy > 1) onClose();
        },
        onPanResponderTerminate: () => drag.set(withSpring(0, motionSprings.snappy)),
      }),
    [drag, onClose],
  );
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drag.get() }] }));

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
      <Animated.View style={[styles.sheet, dragStyle]} pointerEvents="box-none">
        <Animated.View
          accessibilityViewIsModal
          style={[
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.lg,
              borderTopRightRadius: radius.lg,
              borderWidth: 1,
              borderBottomWidth: 0,
              borderColor: colors.border,
              ...theme.elevation[3],
              paddingBottom: Math.max(insets.bottom, space(4)),
              maxHeight: height * 0.9,
            },
            panelStyle,
          ]}
        >
          <View {...pan.panHandlers} testID={testID ? `${testID}-handle` : undefined}>
            <View style={[styles.grabber, { backgroundColor: colors.textFaint }]} />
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
                  <Text variant="title" accessibilityRole="header">
                    {title}
                  </Text>
                ) : null}
              </View>
              <IconButton icon="close" accessibilityLabel={t('actions.close')} onPress={onClose} />
            </View>
          </View>
          <View style={{ paddingHorizontal: space(4) }}>{children}</View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginTop: 8 },
});
