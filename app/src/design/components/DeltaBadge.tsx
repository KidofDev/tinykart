import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import { withAlpha } from '../color';
import { deltaTone, formatDeltaMs, type DeltaTone } from '../format';
import { useTheme } from '../theme';
import { Icon } from './Icon';
import { NumericText } from './NumericText';

export interface DeltaBadgeProps {
  /** Negative = faster. null = no reference. */
  deltaMs: number | null | undefined;
  digits?: 1 | 2 | 3;
  size?: 'sm' | 'md';
  /** Mark as a personal best (violet) regardless of sign. */
  personalBest?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Signed delta chip. Colour + sign + arrow: never colour alone (colour-blind drivers). */
export function DeltaBadge({
  deltaMs,
  digits = 2,
  size = 'md',
  personalBest = false,
  style,
  testID,
}: DeltaBadgeProps) {
  const { colors, radius, space } = useTheme();
  const { t } = useTranslation('common');
  const tone: DeltaTone = deltaTone(deltaMs);
  const fg = personalBest
    ? colors.personalBest
    : tone === 'faster'
      ? colors.faster
      : tone === 'slower'
        ? colors.slower
        : colors.textDim;
  const text = formatDeltaMs(deltaMs, digits);
  const abs = deltaMs == null ? '' : formatDeltaMs(Math.abs(deltaMs), digits).slice(1);
  const label =
    deltaMs == null
      ? t('delta.none')
      : tone === 'faster'
        ? t('delta.faster', { value: abs })
        : tone === 'slower'
          ? t('delta.slower', { value: abs })
          : t('delta.equal');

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
          paddingHorizontal: space(size === 'sm' ? 1.5 : 2),
          paddingVertical: space(0.5),
          borderRadius: radius.sm,
          backgroundColor: withAlpha(fg, 0.14),
        },
        style,
      ]}
    >
      {tone !== 'neutral' && (
        <Icon
          name={tone === 'faster' ? 'arrowDown' : 'arrowUp'}
          size={size === 'sm' ? 12 : 16}
          rawColor={fg}
          strokeWidth={2.5}
        />
      )}
      <NumericText
        value={text}
        variant="numericS"
        rawColor={fg}
        fontSize={size === 'sm' ? 15 : 20}
        accessibilityLabel={label}
      />
    </View>
  );
}
