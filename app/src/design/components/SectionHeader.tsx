import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '../theme';
import { Text } from './Text';

export interface SectionHeaderProps {
  title: string;
  /** Text button at the right; `testID` lands on the pressable. */
  action?: { label: string; onPress: () => void; testID?: string };
  style?: StyleProp<ViewStyle>;
}

export function SectionHeader({ title, action, style }: SectionHeaderProps) {
  const { space } = useTheme();
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: space(4),
          paddingTop: space(6),
          paddingBottom: space(2),
        },
        style,
      ]}
    >
      <Text variant="label" color="textDim" accessibilityRole="header">
        {title}
      </Text>
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          testID={action.testID}
          hitSlop={14}
          style={{ minHeight: 24, justifyContent: 'center' }}
        >
          <Text variant="caption" color="accent">
            {action.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
