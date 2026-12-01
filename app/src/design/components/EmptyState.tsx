import { type StyleProp, type ViewStyle } from 'react-native';

import type { IconName } from '../icons';
import { FadeIn } from '../motion/FadeIn';
import { useTheme } from '../theme';
import { Button } from './Button';
import { Icon } from './Icon';
import { Text } from './Text';

export interface EmptyStateProps {
  icon?: IconName;
  title: string;
  message?: string;
  action?: { label: string; onPress: () => void };
  style?: StyleProp<ViewStyle>;
}

/** Fades in (rises slightly unless Reduce Motion) so an empty screen never just pops. */
export function EmptyState({ icon = 'flag', title, message, action, style }: EmptyStateProps) {
  const { space } = useTheme();
  return (
    <FadeIn style={[{ alignItems: 'center', padding: space(8), gap: space(3) }, style]}>
      <Icon name={icon} size={48} color="textFaint" />
      <Text variant="headline" align="center" accessibilityRole="header">
        {title}
      </Text>
      {message ? (
        <Text variant="caption" color="textDim" align="center">
          {message}
        </Text>
      ) : null}
      {action ? (
        <Button label={action.label} onPress={action.onPress} style={{ marginTop: space(3) }} />
      ) : null}
    </FadeIn>
  );
}
