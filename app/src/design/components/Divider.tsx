import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '../theme';

export interface DividerProps {
  /** Left inset in grid units (aligns with list text). */
  inset?: number;
  vertical?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Divider({ inset = 0, vertical = false, style }: DividerProps) {
  const { colors, space } = useTheme();
  return (
    <View
      importantForAccessibility="no"
      accessibilityElementsHidden
      style={[
        vertical
          ? { width: StyleSheet.hairlineWidth, alignSelf: 'stretch' }
          : { height: StyleSheet.hairlineWidth, marginLeft: space(inset) },
        { backgroundColor: colors.border },
        style,
      ]}
    />
  );
}
