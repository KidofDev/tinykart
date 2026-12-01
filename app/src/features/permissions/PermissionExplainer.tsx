/** Explanation shown before a system permission prompt: why, when, what stays on the phone. */
import { View } from 'react-native';

import { Button, Card, Icon, Text, useTheme, type IconName } from '@/design';

export function PermissionExplainer({
  icon,
  title,
  points,
  primary,
  onPrimary,
  secondary,
  onSecondary,
  busy,
  testID,
}: {
  /** Optional lead icon above the title. */
  icon?: IconName;
  title: string;
  points: readonly { icon: IconName; text: string }[];
  primary: string;
  onPrimary: () => void;
  secondary?: string;
  onSecondary?: () => void;
  busy?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space(5) }} testID={testID}>
      <View style={{ gap: theme.space(3) }}>
        {icon ? <Icon name={icon} size={40} color="accent" /> : null}
        <Text variant="title" accessibilityRole="header">
          {title}
        </Text>
      </View>
      <Card padding={4}>
        <View style={{ gap: theme.space(4) }}>
          {points.map((p) => (
            <View key={p.text} style={{ flexDirection: 'row', gap: theme.space(3) }}>
              <Icon name={p.icon} size={22} color="accent" />
              <Text style={{ flex: 1 }}>{p.text}</Text>
            </View>
          ))}
        </View>
      </Card>
      <View style={{ gap: theme.space(2) }}>
        <Button
          label={primary}
          block
          size="lg"
          loading={busy}
          onPress={onPrimary}
          testID={testID ? `${testID}-allow` : undefined}
        />
        {secondary && onSecondary ? (
          <Button
            label={secondary}
            variant="secondary"
            block
            onPress={onSecondary}
            testID={testID ? `${testID}-skip` : undefined}
          />
        ) : null}
      </View>
    </View>
  );
}
