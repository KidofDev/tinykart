import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { haptic } from '../haptics';
import type { IconName } from '../icons';
import { useTheme } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

export interface ChipProps {
  label: string;
  /** Defined → toggle semantics (filter chip). */
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Filter / tag chip. 32 pt high with a 44 pt touch area. */
export function Chip({
  label,
  selected,
  onPress,
  icon,
  disabled = false,
  style,
  testID,
}: ChipProps) {
  const { colors, radius, space } = useTheme();
  const toggle = selected !== undefined;
  const on = selected === true;
  return (
    <Pressable
      accessibilityRole={toggle ? 'togglebutton' : 'button'}
      accessibilityLabel={label}
      accessibilityState={{ selected: on, checked: toggle ? on : undefined, disabled }}
      disabled={disabled || !onPress}
      hitSlop={6}
      testID={testID}
      onPress={() => {
        haptic('select');
        onPress?.();
      }}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-start',
          gap: 6,
          minHeight: 32,
          paddingHorizontal: space(3),
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: on ? colors.accent : colors.border,
          backgroundColor: on ? colors.accentSoft : pressed ? colors.pressed : 'transparent',
          opacity: disabled ? 0.45 : 1,
        },
        style,
      ]}
    >
      {on ? (
        <Icon name="check" size={16} color="accent" />
      ) : icon ? (
        <Icon name={icon} size={16} color="textDim" />
      ) : null}
      <Text variant="caption" color={on ? 'accent' : 'text'}>
        {label}
      </Text>
    </Pressable>
  );
}
