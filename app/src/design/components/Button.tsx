import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { compose } from '../color';
import type { HapticKind } from '../haptics';
import type { IconName } from '../icons';
import { PressableScale } from '../motion/PressableScale';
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
  /** Failed state: 2 pt `danger` outline (the label then says « Retry »). */
  error?: boolean;
  /** Stretch to the container width. */
  block?: boolean;
  /** Haptic fired on press (none by default). */
  haptic?: HapticKind;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** `md` = the 52 pt main button of the direction; `sm` keeps a 44 pt hit area. */
const HEIGHT: Record<ButtonSize, number> = { sm: 36, md: 52, lg: 60 };

/** Text button. One `primary` per screen: the obvious main action. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  error = false,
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
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      hitSlop={slop}
      testID={testID}
      haptic={hapticKind}
      scaleTo={block || size === 'lg' ? 0.98 : 0.96}
      onPress={() => onPress?.()}
      style={({ pressed }) => [
        styles.base,
        {
          height,
          minWidth: HIT,
          paddingHorizontal: space(size === 'lg' ? 6 : size === 'md' ? 5 : 3),
          borderRadius: radius.md,
          // pressed = the `pressed` veil over the fill (never a different colour)
          backgroundColor: pressed
            ? compose(bg[variant] === 'transparent' ? colors.bg : bg[variant], colors.pressed)
            : bg[variant],
          // interactive outline = textFaint (never `border`); failure = 2 pt danger
          borderColor: error
            ? colors.danger
            : variant === 'secondary'
              ? colors.textFaint
              : 'transparent',
          borderWidth: error ? 2 : 1,
          opacity: disabled ? 0.4 : 1,
        },
        block && styles.block,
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
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  block: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center' },
});
