import type { ReactNode } from 'react';
import {
  ScrollView,
  View,
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { useTheme } from '../theme';

export interface ScreenProps {
  children: ReactNode;
  /** Wrap content in a ScrollView. */
  scroll?: boolean;
  /** Safe-area edges to pad (default all but bottom when scrolling: content flows under). */
  edges?: readonly Edge[];
  /** Horizontal padding in grid units (default 4 = 16 pt). */
  padding?: number;
  /** Fixed element pinned at the bottom (main action). */
  footer?: ReactNode;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Root of every screen: themed background, safe areas, status bar, optional scroll + footer. */
export function Screen({
  children,
  scroll = false,
  edges = ['top', 'left', 'right', 'bottom'],
  padding = 4,
  footer,
  refreshControl,
  style,
  contentStyle,
  testID,
}: ScreenProps) {
  const { colors, space, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const has = (e: Edge) => edges.includes(e);
  const pad: ViewStyle = {
    paddingTop: has('top') ? insets.top : 0,
    paddingLeft: (has('left') ? insets.left : 0) + space(padding),
    paddingRight: (has('right') ? insets.right : 0) + space(padding),
  };
  const bottom = has('bottom') ? insets.bottom : 0;

  return (
    <View testID={testID} style={[{ flex: 1, backgroundColor: colors.bg }, style]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {scroll ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[
            pad,
            { paddingBottom: footer ? space(4) : bottom + space(6) },
            contentStyle,
          ]}
          refreshControl={refreshControl}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="never"
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, pad, !footer && { paddingBottom: bottom }, contentStyle]}>
          {children}
        </View>
      )}
      {footer ? (
        <View
          style={{
            paddingHorizontal: space(padding),
            paddingTop: space(3),
            paddingBottom: bottom + space(3),
            backgroundColor: colors.bg,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          }}
        >
          {footer}
        </View>
      ) : null}
    </View>
  );
}
