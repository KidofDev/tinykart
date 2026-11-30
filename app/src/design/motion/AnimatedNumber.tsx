import { useEffect, useState } from 'react';
import type { StyleProp, TextStyle } from 'react-native';
import { runOnJS, useAnimatedReaction, useSharedValue, withTiming } from 'react-native-reanimated';

import { NumericText, spokenNumber } from '../components/NumericText';
import type { TextColor } from '../components/Text';
import { motionDurations } from './durations';
import { motionCurves } from './tokens';
import { useMotion } from './useMotion';

export interface AnimatedNumberProps {
  value: number | null;
  /** Turns the (animated) number into text. Called on the JS thread. */
  format: (n: number) => string;
  variant?: 'numericXL' | 'numericL' | 'numericM' | 'numericS';
  testID?: string;
  /**
   * Value the first display rolls from (default 0). `null` shows the value directly on mount;
   * later changes still roll.
   */
  from?: number | null;
  /** Roll duration (default 400 ms, emphasis). */
  durationMs?: number;
  color?: TextColor;
  rawColor?: string;
  align?: 'left' | 'center' | 'right';
  /** Spoken text (default: the final formatted value). */
  accessibilityLabel?: string;
  style?: StyleProp<TextStyle>;
}

/**
 * Number that rolls to its value (decelerating, tabular figures so nothing jitters). Screen
 * readers always get the final value, never the intermediate ones. Under Reduce Motion the
 * value is shown directly. Not for the Live screen: the roll updates text on the JS thread.
 */
export function AnimatedNumber({
  value,
  format,
  variant = 'numericM',
  testID,
  from = 0,
  durationMs = motionDurations.emphasis,
  color,
  rawColor,
  align,
  accessibilityLabel,
  style,
}: AnimatedNumberProps) {
  const { reduced } = useMotion();
  const start = reduced || from == null || value == null ? value : from;
  const [shown, setShown] = useState<number | null>(start);
  const n = useSharedValue<number>(start ?? 0);

  useEffect(() => {
    if (value == null) return;
    n.set(
      reduced
        ? value
        : withTiming(value, { duration: durationMs, easing: motionCurves.decelerate }),
    );
  }, [value, reduced, durationMs, n]);

  useAnimatedReaction(
    () => n.get(),
    (cur, prev) => {
      if (cur !== prev) runOnJS(setShown)(cur);
    },
  );

  const finalText = value == null ? '—' : format(value);
  const text = value == null || shown == null ? '—' : format(shown);
  return (
    <NumericText
      value={text}
      variant={variant}
      color={color}
      rawColor={rawColor}
      align={align}
      style={style}
      accessibilityLabel={accessibilityLabel ?? spokenNumber(finalText)}
      testID={testID}
    />
  );
}
