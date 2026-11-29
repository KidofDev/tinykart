import {
  PixelRatio,
  StyleSheet,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { useTheme } from '../theme';
import type { NumericVariant } from '../tokens';
import { Text, type TextColor } from './Text';

export interface NumericTextProps {
  /** Already formatted value (`1:23.46`, `−0.42`, `25`). */
  value: string;
  variant?: NumericVariant;
  color?: TextColor;
  /** Raw colour (Live screen); wins over `color`. */
  rawColor?: string;
  /**
   * Lay every glyph in a fixed-width cell, so the number never jitters even if the font or the
   * platform ignores tabular figures. Use for running clocks and big live numbers.
   */
  monospaceDigits?: boolean;
  /** Override font size (Live screen sizes to the viewport). */
  fontSize?: number;
  align?: 'left' | 'center' | 'right';
  /** Override the variant's font-scaling cap (1 = fixed size, e.g. share image). */
  maxFontSizeMultiplier?: number;
  accessibilityLabel?: string;
  style?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Width of a glyph cell in em, for Barlow Condensed tabular figures. */
const DIGIT_EM = 0.5;
const NARROW_EM = 0.24;
const NARROW = new Set([':', '.', ',', ' ']);

/** Replaces U+2212 for screen readers that would skip it. */
export function spokenNumber(value: string): string {
  return value.replace(/−/g, '-');
}

/** Numbers with tabular figures that do not jump while they change. */
export function NumericText({
  value,
  variant = 'numericM',
  color = 'text',
  rawColor,
  monospaceDigits = false,
  fontSize,
  align = 'left',
  maxFontSizeMultiplier,
  accessibilityLabel,
  style,
  containerStyle,
  testID,
}: NumericTextProps) {
  const theme = useTheme();
  const t = theme.typography[variant];
  const size = fontSize ?? t.fontSize;
  const lineHeight = Math.round(size * (t.lineHeight / t.fontSize));
  const sizeStyle: TextStyle = { fontSize: size, lineHeight };
  const colorStyle: TextStyle | null = rawColor ? { color: rawColor } : null;
  const label = accessibilityLabel ?? spokenNumber(value);
  const cap = maxFontSizeMultiplier ?? t.maxFontSizeMultiplier;

  if (!monospaceDigits) {
    return (
      <Text
        variant={variant}
        color={color}
        align={align}
        style={[sizeStyle, colorStyle, style]}
        accessibilityLabel={label}
        testID={testID}
        numberOfLines={1}
        maxFontSizeMultiplier={cap}
      >
        {value}
      </Text>
    );
  }

  // Cells scale with the user's font scale, within the variant cap.
  const scale = Math.min(PixelRatio.getFontScale(), cap);
  const em = size * scale;
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      testID={testID}
      style={[
        styles.row,
        align === 'center' && styles.center,
        align === 'right' && styles.right,
        containerStyle,
      ]}
    >
      {Array.from(value).map((ch, i) => (
        <Text
          key={i}
          variant={variant}
          color={color}
          align="center"
          importantForAccessibility="no"
          maxFontSizeMultiplier={cap}
          accessibilityElementsHidden
          style={[
            sizeStyle,
            colorStyle,
            { width: em * (NARROW.has(ch) ? NARROW_EM : DIGIT_EM) },
            style,
          ]}
        >
          {ch}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline' },
  center: { justifyContent: 'center' },
  right: { justifyContent: 'flex-end' },
});
