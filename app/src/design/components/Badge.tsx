/**
 * Badge — pill with a glyph and a label in capitals, outline and text in the semantic colour on
 * `surfaceAlt` (.design/GUIDE.md §5). The glyph (★ ▲ ▼ …) is part of the meaning: the colour
 * never carries it alone. Not interactive (a tappable badge is a Chip).
 */
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '../theme';
import type { DesignColors } from '../tokens';
import { Text } from './Text';

export type BadgeTone = 'best' | 'faster' | 'slower' | 'warning' | 'danger' | 'accent' | 'neutral';

const TONE_COLOR: Record<BadgeTone, keyof DesignColors> = {
  best: 'personalBest',
  faster: 'faster',
  slower: 'slower',
  warning: 'warning',
  danger: 'danger',
  accent: 'accent',
  neutral: 'textDim',
};

/** Default glyph of a tone. */
export const BADGE_GLYPH: Record<BadgeTone, string> = {
  best: '★',
  faster: '▲',
  slower: '▼',
  warning: '▲',
  danger: '▲',
  accent: '●',
  neutral: '●',
};

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  /** Overrides the default glyph of the tone; `null` hides it. */
  glyph?: string | null;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Badge({ label, tone = 'neutral', glyph, style, testID }: BadgeProps) {
  const { colors, radius, space } = useTheme();
  const color = colors[TONE_COLOR[tone]] as string;
  const g = glyph === undefined ? BADGE_GLYPH[tone] : glyph;
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      testID={testID}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-start',
          gap: space(1),
          paddingVertical: space(1),
          paddingHorizontal: space(2.5),
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: color,
          backgroundColor: colors.surfaceAlt,
        },
        style,
      ]}
    >
      {g ? (
        <Text variant="label" style={{ color }} accessibilityElementsHidden>
          {g}
        </Text>
      ) : null}
      <Text variant="label" style={{ color }}>
        {label}
      </Text>
    </View>
  );
}
