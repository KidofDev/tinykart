import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { compose } from '../color';
import { haptic, type HapticKind } from '../haptics';
import type { IconName } from '../icons';
import { useTheme } from '../theme';
import { HIT } from '../tokens';
import { Icon } from './Icon';
import type { TextColor } from './Text';

export interface IconButtonProps {
  icon: IconName;
  /** Required: an icon alone has no visible text. */
  accessibilityLabel: string;
  onPress?: () => void;
  variant?: 'plain' | 'tonal' | 'filled';
  /** Visual size; the touch target is always ≥ 44 pt. */
  size?: number;
  color?: TextColor;
  disabled?: boolean;
  selected?: boolean;
  haptic?: HapticKind;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  variant = 'plain',
  size = HIT,
  color,
  disabled = false,
  selected,
  haptic: hapticKind,
  style,
  testID,
}: IconButtonProps) {
  const { colors, radius } = useTheme();
  const bg =
    variant === 'filled' ? colors.accent : variant === 'tonal' ? colors.surfaceAlt : 'transparent';
  const fg: TextColor = color ?? (variant === 'filled' ? 'onAccent' : 'text');
  const slop = Math.max(0, (HIT - size) / 2);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      hitSlop={slop}
      testID={testID}
      onPress={() => {
        if (hapticKind) haptic(hapticKind);
        onPress?.();
      }}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed
            ? variant === 'plain'
              ? colors.pressed
              : compose(bg, colors.pressed)
            : bg,
          borderWidth: variant === 'tonal' ? 1 : 0,
          borderColor: colors.textFaint,
          opacity: disabled ? 0.4 : 1,
        },
        style,
      ]}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} color={fg} />
    </Pressable>
  );
}
