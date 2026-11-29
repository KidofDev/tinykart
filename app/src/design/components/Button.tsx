import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { haptic, type HapticKind } from '../haptics';
import type { IconName } from '../icons';
import { useTheme } from '../theme';
import { HIT } from '../tokens';
import { Icon } from './Icon';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  /** Stretch to the container width. */
  block?: boolean;
  /** Haptic fired on press (none by default). */
  haptic?: HapticKind;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const HEIGHT: Record<ButtonSize, number> = { sm: 36, md: 48, lg: 60 };

/** Text button. One `primary` per screen: the obvious main action. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  block = false,
  haptic: hapticKind,
  accessibilityLabel,
  accessibilityHint,
  style,
  testID,
}: ButtonProps) {
  const { colors, radius, space, fontFamilies } = useTheme();
  const inactive = disabled || loading;
  const height = HEIGHT[size];

  const bg: Record<ButtonVariant, string> = {
    primary: colors.accent,
    secondary: colors.surfaceAlt,
    ghost: 'transparent',
    danger: colors.danger,
  };
  // Danger label uses the page background: ≥ 4.5:1 on the danger fill in both themes.
  const fg: Record<ButtonVariant, string> = {
    primary: colors.onAccent,
    secondary: colors.text,
    ghost: colors.accent,
    danger: colors.bg,
  };
  const fgColor = fg[variant];
  // Extra hit area so `sm` still offers a 44 pt target.
  const slop = Math.max(0, (HIT - height) / 2);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      hitSlop={slop}
      testID={testID}
      onPress={() => {
        if (hapticKind) haptic(hapticKind);
        onPress?.();
      }}
      style={({ pressed }) => [
        styles.base,
        {
          height,
          minWidth: HIT,
          paddingHorizontal: space(size === 'lg' ? 6 : size === 'md' ? 5 : 3),
          borderRadius: size === 'lg' ? radius.lg : radius.md,
          backgroundColor: bg[variant],
          borderColor: variant === 'secondary' ? colors.border : 'transparent',
          opacity: inactive ? 0.45 : 1,
        },
        block && styles.block,
        pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] },
        style,
      ]}
    >
      <View style={[styles.row, { gap: space(2) }]}>
        {loading ? (
          <ActivityIndicator color={fgColor} size="small" />
        ) : icon ? (
          <Icon name={icon} size={size === 'sm' ? 18 : 22} rawColor={fgColor} />
        ) : null}
        <Text
          variant={size === 'sm' ? 'caption' : 'bodyStrong'}
          style={{ color: fgColor, fontFamily: fontFamilies.textSemiBold }}
          numberOfLines={1}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  block: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center' },
});
