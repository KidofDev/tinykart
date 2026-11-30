import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import type { HapticKind } from '../haptics';
import type { IconName } from '../icons';
import { PressableScale } from '../motion/PressableScale';
import { useTheme } from '../theme';
import { Icon } from './Icon';
import { Text, type TextColor } from './Text';

export interface ListItemProps {
  title: string;
  subtitle?: string;
  icon?: IconName;
  iconColor?: TextColor;
  /** Value shown on the right (tabular). */
  value?: string;
  /** Custom right element (Toggle, badge…). */
  right?: ReactNode;
  /** Shows a chevron when pressable (default true if `onPress`). */
  chevron?: boolean;
  onPress?: () => void;
  destructive?: boolean;
  disabled?: boolean;
  haptic?: HapticKind;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** 56 pt row: icon · title/subtitle · value / control / chevron. */
export function ListItem({
  title,
  subtitle,
  icon,
  iconColor,
  value,
  right,
  chevron,
  onPress,
  destructive = false,
  disabled = false,
  haptic: hapticKind,
  accessibilityHint,
  style,
  testID,
}: ListItemProps) {
  const { colors, space, radius } = useTheme();
  const showChevron = chevron ?? !!onPress;
  const content = (
    <>
      {icon ? (
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: radius.md,
            backgroundColor: colors.surfaceAlt,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={icon} size={20} color={iconColor ?? (destructive ? 'danger' : 'accent')} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body" color={destructive ? 'danger' : 'text'} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" color="textDim" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="bodyStrong" color="textDim" tabular numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {right}
      {showChevron ? <Icon name="chevronRight" size={20} color="textFaint" /> : null}
    </>
  );
  const rowStyle: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 56,
    paddingHorizontal: space(4),
    paddingVertical: space(2),
    opacity: disabled ? 0.45 : 1,
  };
  const a11yLabel = [title, subtitle, value].filter(Boolean).join(', ');
  if (!onPress) {
    return (
      <View
        style={[rowStyle, style]}
        testID={testID}
        accessible={!right}
        accessibilityLabel={right ? undefined : a11yLabel}
      >
        {content}
      </View>
    );
  }
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      testID={testID}
      haptic={hapticKind}
      scaleTo={0.985}
      onPress={() => onPress()}
      style={({ pressed }) => [rowStyle, pressed && { backgroundColor: colors.pressed }, style]}
    >
      {content}
    </PressableScale>
  );
}
