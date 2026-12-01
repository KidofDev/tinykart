import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  AccessibilityInfo,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { Icon } from '../components/Icon';
import { Text } from '../components/Text';
import type { IconName } from '../icons';
import { haptic } from '../haptics';
import { useTheme } from '../theme';
import { HIT } from '../tokens';
import { motionDurations } from './durations';
import { motionCurves, motionSprings } from './tokens';
import { useMotion } from './useMotion';

// ---------------------------------------------------------------- toast (undo instead of confirm)
export interface ToastOptions {
  message: string;
  /** e.g. { label: t('common:actions.undo'), onPress: restore } */
  action?: { label: string; onPress: () => void };
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
  /** default 3000 ms (5000 with an action: it must stay reachable) */
  durationMs?: number;
}

export interface ToastApi {
  show: (o: ToastOptions) => void;
  hide: () => void;
}

/** Default time on screen (ms). */
export const TOAST_DURATION_MS = 3000;
/** Time on screen when the toast carries an action (« Undo »). */
export const TOAST_ACTION_DURATION_MS = 5000;
/** Entry distance (pt) of the slide from the bottom. */
const ENTER_DY = 80;
/** Drag beyond which a release dismisses the toast (pt). */
const SWIPE_DISMISS_Y = 36;
const SWIPE_DISMISS_X = 96;

const ToastContext = createContext<ToastApi>({ show: () => {}, hide: () => {} });

type Current = ToastOptions & { id: number; closing: boolean };

/**
 * Hosts one toast at a time (a new one replaces the current one). Mount once near the root.
 * `bottomOffset` keeps the toast above the tab bar.
 */
export function ToastProvider({
  children,
  bottomOffset = 96,
}: {
  children: ReactNode;
  bottomOffset?: number;
}) {
  const [toast, setToast] = useState<Current | null>(null);
  const nextId = useRef(1);
  const show = useCallback((o: ToastOptions) => {
    const id = nextId.current++;
    setToast({ ...o, id, closing: false });
  }, []);
  const hide = useCallback(() => setToast((cur) => (cur ? { ...cur, closing: true } : cur)), []);
  const remove = useCallback((id: number) => setToast((cur) => (cur?.id === id ? null : cur)), []);
  const api = useMemo(() => ({ show, hide }), [show, hide]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? (
        <ToastView key={toast.id} toast={toast} bottomOffset={bottomOffset} onGone={remove} />
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

function ToastView({
  toast,
  bottomOffset,
  onGone,
}: {
  toast: Current;
  bottomOffset: number;
  onGone: (id: number) => void;
}) {
  const theme = useTheme();
  const { colors, space, radius } = theme;
  const { t } = useTranslation('common');
  const { reduced } = useMotion();
  const { id, message, action, tone = 'neutral', durationMs, closing } = toast;
  const shownMs = durationMs ?? (action ? TOAST_ACTION_DURATION_MS : TOAST_DURATION_MS);

  const p = useSharedValue(0);
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const leaving = useSharedValue(false);
  /** Auto close is paused while the finger holds the toast. */
  const [held, setHeld] = useState(false);

  const gone = useCallback(() => onGone(id), [onGone, id]);

  /** Animates out (towards `towards`, or in place) then removes the toast. */
  const dismiss = useCallback(
    (towards?: { x: number; y: number }) => {
      if (leaving.get()) return;
      leaving.set(true);
      const out = { duration: motionDurations.fast, easing: motionCurves.accelerate };
      if (towards && !reduced) {
        dx.set(withTiming(towards.x, out));
        dy.set(withTiming(towards.y, out));
      }
      p.set(
        withTiming(0, out, (finished) => {
          'worklet';
          if (finished) runOnJS(gone)();
        }),
      );
    },
    [reduced, dx, dy, p, gone, leaving],
  );

  // enter, announce, light haptic — once per toast (keyed by id)
  useEffect(() => {
    p.set(
      reduced
        ? withTiming(1, { duration: motionDurations.standard, easing: motionCurves.decelerate })
        : withSpring(1, motionSprings.gentle),
    );
    haptic('tap');
    // Android reads the live region; iOS needs an explicit announcement
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // auto close (restarts after the toast is let go)
  useEffect(() => {
    if (held) return;
    const timer = setTimeout(() => dismiss(), shownMs);
    return () => clearTimeout(timer);
  }, [held, shownMs, dismiss]);

  useEffect(() => {
    if (closing) dismiss();
  }, [closing, dismiss]);

  const pan = useMemo(() => {
    const back = () => {
      dx.set(withSpring(0, motionSprings.snappy));
      dy.set(withSpring(0, motionSprings.snappy));
      setHeld(false);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 6 || Math.abs(g.dx) > 6,
      onPanResponderGrant: () => setHeld(true),
      onPanResponderMove: (_e, g) => {
        dx.set(g.dx);
        dy.set(Math.max(0, g.dy));
      },
      onPanResponderRelease: (_e, g) => {
        if (g.dy > SWIPE_DISMISS_Y || g.vy > 0.8) dismiss({ x: g.dx, y: ENTER_DY * 2 });
        else if (Math.abs(g.dx) > SWIPE_DISMISS_X || Math.abs(g.vx) > 1)
          dismiss({ x: Math.sign(g.dx) * 600, y: 0 });
        else back();
      },
      onPanResponderTerminate: back,
    });
  }, [dx, dy, dismiss]);

  const style = useAnimatedStyle(() => ({
    opacity: reduced ? p.get() : Math.min(1, p.get() * 1.5),
    transform: [
      { translateX: dx.get() },
      { translateY: dy.get() + (reduced ? 0 : (1 - p.get()) * ENTER_DY) },
    ],
  }));

  const sign: { icon: IconName; color: string } =
    tone === 'success'
      ? { icon: 'check', color: colors.faster }
      : tone === 'warning'
        ? { icon: 'warning', color: colors.warning }
        : tone === 'danger'
          ? { icon: 'close', color: colors.danger }
          : { icon: 'info', color: colors.accent };

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.host]}>
      <Animated.View
        {...pan.panHandlers}
        testID="toast"
        accessibilityLiveRegion="polite"
        accessibilityActions={[{ name: 'escape', label: t('actions.close') }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'escape') dismiss();
        }}
        onAccessibilityEscape={() => dismiss()}
        style={[
          styles.toast,
          {
            left: space(4),
            right: space(4),
            bottom: bottomOffset,
            minHeight: HIT + space(2),
            paddingLeft: space(4),
            paddingRight: action ? space(1) : space(4),
            gap: space(2),
            borderRadius: radius.md,
            backgroundColor: colors.surfaceAlt,
            borderColor: colors.border,
            ...theme.elevation[2],
          },
          style,
        ]}
      >
        <Icon name={sign.icon} size={20} rawColor={sign.color} />
        <Text variant="body" numberOfLines={3} style={{ flex: 1, paddingVertical: space(3) }}>
          {message}
        </Text>
        {action ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action.label}
            testID="toast-action"
            hitSlop={4}
            onPress={() => {
              haptic('tap');
              action.onPress();
              dismiss();
            }}
            style={({ pressed }) => ({
              minHeight: HIT,
              minWidth: HIT,
              paddingHorizontal: space(3),
              borderRadius: radius.sm,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text variant="bodyStrong" color="accent">
              {action.label}
            </Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { zIndex: 1000, elevation: 1000 },
  toast: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
});
