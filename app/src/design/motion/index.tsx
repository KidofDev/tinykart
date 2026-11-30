/**
 * SEAM (lead) — motion system public API. The `motion` agent owns this folder and replaces these
 * minimal implementations (Reanimated + Gesture Handler, UI thread, Reduce Motion aware) WITHOUT
 * changing the exported names and props below, so `ux`, `onboarding` and `auth` can use them now.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { Pressable, View, type PressableProps, type ViewStyle, type StyleProp } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { Text } from '../components/Text';
import { useTheme } from '../theme';

/** Named durations (ms). Reduce Motion → use `useMotion().reduced` to switch to fades. */
export const motionDurations = { fast: 150, standard: 250, emphasis: 400 } as const;

export function useMotion() {
  const reduced = useReducedMotion();
  return { reduced, durations: motionDurations };
}

/** Pressable that scales down slightly while pressed (no scale under Reduce Motion). */
export function PressableScale({
  children,
  style,
  ...rest
}: PressableProps & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable {...rest} style={style}>
      {children}
    </Pressable>
  );
}

/** Wrap list items: they enter in cascade (index × stagger). */
export function FadeInItem({ children }: { index: number; children: ReactNode }) {
  return <View>{children}</View>;
}

/** Number that rolls to its value. `format` turns the animated number into text. */
export function AnimatedNumber({
  value,
  format,
  testID,
}: {
  value: number | null;
  format: (n: number) => string;
  variant?: 'numericXL' | 'numericL' | 'numericM' | 'numericS';
  testID?: string;
}) {
  return <Text testID={testID}>{value == null ? '—' : format(value)}</Text>;
}

/** Loading placeholder block (shimmer). */
export function Skeleton({
  width,
  height,
  radius,
  style,
}: {
  width?: number | `${number}%`;
  height: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width: width ?? '100%',
          height,
          borderRadius: radius ?? theme.radius.md,
          backgroundColor: theme.colors.surfaceAlt,
        },
        style,
      ]}
    />
  );
}

// ---------------------------------------------------------------- toast (undo instead of confirm)
export interface ToastOptions {
  message: string;
  /** e.g. { label: t('common:actions.undo'), onPress: restore } */
  action?: { label: string; onPress: () => void };
  tone?: 'neutral' | 'success' | 'danger';
  /** default 5000 ms */
  durationMs?: number;
}

interface ToastApi {
  show: (o: ToastOptions) => void;
  hide: () => void;
}

const ToastContext = createContext<ToastApi>({ show: () => {}, hide: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastOptions | null>(null);
  const hide = useCallback(() => setToast(null), []);
  const show = useCallback((o: ToastOptions) => {
    setToast(o);
    setTimeout(() => setToast((cur) => (cur === o ? null : cur)), o.durationMs ?? 5000);
  }, []);
  const api = useMemo(() => ({ show, hide }), [show, hide]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? (
        <View
          accessibilityLiveRegion="polite"
          testID="toast"
          style={{ position: 'absolute', left: 16, right: 16, bottom: 96 }}
        >
          <Text>{toast.message}</Text>
          {toast.action ? (
            <Pressable
              accessibilityRole="button"
              testID="toast-action"
              onPress={() => {
                toast.action?.onPress();
                hide();
              }}
            >
              <Text>{toast.action.label}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  return useContext(ToastContext);
}
