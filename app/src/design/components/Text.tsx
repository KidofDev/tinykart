import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';

import { useTheme } from '../theme';
import type { DesignColors, NumericVariant, TypeVariant } from '../tokens';

export type TextColor = {
  [K in keyof DesignColors]: DesignColors[K] extends string ? K : never;
}[keyof DesignColors];

export interface TextProps extends RNTextProps {
  variant?: TypeVariant | NumericVariant;
  /** Theme colour token (default `text`). Use `style` for a raw colour only when unavoidable. */
  color?: TextColor;
  align?: TextStyle['textAlign'];
  /** Force tabular figures (always on for numeric variants). */
  tabular?: boolean;
}

/** Themed text. Respects system font scaling, capped per variant (`maxFontSizeMultiplier`). */
export function Text({
  variant = 'body',
  color = 'text',
  align,
  tabular,
  style,
  maxFontSizeMultiplier,
  ...rest
}: TextProps) {
  const theme = useTheme();
  const t = theme.typography[variant];
  const numeric = variant.startsWith('numeric') || tabular;
  return (
    <RNText
      allowFontScaling
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? t.maxFontSizeMultiplier}
      style={[
        {
          color: theme.colors[color],
          fontFamily: t.fontFamily,
          fontSize: t.fontSize,
          lineHeight: t.lineHeight,
          letterSpacing: t.letterSpacing,
          textTransform: t.textTransform,
          textAlign: align,
        },
        numeric ? { fontVariant: ['tabular-nums', 'lining-nums'] } : null,
        style,
      ]}
      {...rest}
    />
  );
}
