/**
 * Tab bar of the « Cockpit » direction (.design/GUIDE.md §5): full width, `border` hairline on
 * top, no floating pill. Active tab = accent + filled icon + bold label (never the colour alone);
 * labels are 12 pt minimum. Used through the options of expo-router's `<Tabs>`:
 *
 *   <Tabs screenOptions={cockpitTabScreenOptions(theme)}>
 *     <Tabs.Screen name="index" options={cockpitTab('flag', title, 'tab-track')} />
 */
import type { ReactNode } from 'react';
import { View } from 'react-native';

import type { IconName } from '../icons';
import type { DesignTheme } from '../theme';
import { HIT } from '../tokens';
import { Icon } from './Icon';
import { Text } from './Text';

/** Minimum height of the bar's content (label 12 pt + icon 24 pt + padding, ≥ 44 hit area). */
export const TAB_BAR_HEIGHT = 56;

/** `screenOptions` for the whole `<Tabs>`. */
export function cockpitTabScreenOptions(theme: DesignTheme) {
  return {
    headerShown: false,
    tabBarActiveTintColor: theme.colors.accent,
    tabBarInactiveTintColor: theme.colors.textDim,
    tabBarStyle: {
      backgroundColor: theme.colors.surface,
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      minHeight: TAB_BAR_HEIGHT,
    },
    tabBarItemStyle: { minHeight: HIT },
  } as const;
}

/** Options of one tab: filled icon and bold label when focused. */
export function cockpitTab(icon: IconName, title: string, testID: string) {
  return {
    title,
    tabBarButtonTestID: testID,
    tabBarIcon: ({ color, focused }: { color: unknown; focused: boolean }): ReactNode => (
      <Icon
        name={icon}
        rawColor={typeof color === 'string' ? color : undefined}
        size={24}
        filled={focused}
      />
    ),
    tabBarLabel: ({ color, focused }: { color: unknown; focused: boolean }): ReactNode => (
      <View>
        <Text
          variant="caption"
          maxFontSizeMultiplier={1.3}
          style={{
            color: typeof color === 'string' ? color : undefined,
            fontSize: 12,
            lineHeight: 16,
            fontFamily: focused ? 'Inter_700Bold' : 'Inter_500Medium',
          }}
          numberOfLines={1}
        >
          {title}
        </Text>
      </View>
    ),
  } as const;
}
