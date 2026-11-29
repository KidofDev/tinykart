import type { ReactNode } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { haptic, type HapticKind } from '../haptics';
import { useTheme } from '../theme';
import type { Elevation } from '../tokens';

export interface CardProps {
  children: ReactNode;
  onPress?: () => void;
  variant?: 'surface' | 'outline' | 'sunken';
  elevation?: Elevation;
  /** Padding in grid units (default 4 = 16 pt). */
  padding?: number;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  haptic?: HapticKind;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Surface container. Pressable when `onPress` is given (then announced as a button). */
export function Card({
  children,
  onPress,
  variant = 'surface',
  elevation: elev = 0,
  padding = 4,
  accessibilityLabel,
  accessibilityHint,
  haptic: hapticKind,
  style,
  testID,
}: CardProps) {
  const theme = useTheme();
  const { colors, radius, space } = theme;
  const base: ViewStyle = {
    borderRadius: radius.lg,
    padding: space(padding),
    backgroundColor:
      variant === 'outline' ? 'transparent' : variant === 'sunken' ? colors.bg : colors.surface,
    borderWidth: 1,
    borderColor: variant === 'surface' && theme.scheme === 'dark' ? colors.surface : colors.border,
    ...theme.elevation[elev],
  };
  if (!onPress) {
    return (
      <View style={[base, style]} testID={testID} accessibilityLabel={accessibilityLabel}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      testID={testID}
      onPress={() => {
        if (hapticKind) haptic(hapticKind);
        onPress();
      }}
      style={({ pressed }) => [
        base,
        pressed && { backgroundColor: colors.surfaceAlt, transform: [{ scale: 0.99 }] },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}
