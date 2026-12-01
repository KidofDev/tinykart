import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '../theme';
import type { TraceInputPoint } from '../trace';
import { Badge } from './Badge';
import { Card } from './Card';
import { Icon } from './Icon';
import { NumericText } from './NumericText';
import { Text } from './Text';
import { TraceThumbnail } from './TraceThumbnail';

export interface ActivityMetric {
  label: string;
  value: string;
  unit?: string;
  /** Highlight (e.g. a record). */
  highlight?: boolean;
}

export interface ActivityCardProps {
  title: string;
  /** Wall-clock date (epoch ms or Date); formatted in the current language. */
  date: number | Date;
  /** Secondary line (track, kart, weather…). */
  subtitle?: string;
  trace?: readonly TraceInputPoint[];
  /**
   * Key figures: the first one is the hero (« BEST » in big digits, with the ★ badge when
   * `personalBest`); the others are listed in one caption line under the title.
   */
  metrics: readonly ActivityMetric[];
  /** Shows the record badge. */
  personalBest?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const THUMB_W = 96;
const THUMB_H = 56;

/**
 * Session card (.design/system « Carte de session »): title + date, one caption line, the best
 * time in big digits (label in capitals) with its ★ badge, and the trace bottom right.
 */
export function ActivityCard({
  title,
  date,
  subtitle,
  trace,
  metrics,
  personalBest = false,
  onPress,
  style,
  testID,
}: ActivityCardProps) {
  const { colors, space } = useTheme();
  const { t, i18n } = useTranslation('common');
  const when = formatDate(date, i18n.language);
  const [hero, ...rest] = metrics;
  const line = [subtitle, ...rest.map((m) => `${m.label} ${m.value}${m.unit ? ` ${m.unit}` : ''}`)]
    .filter(Boolean)
    .join(' · ');
  const a11y = [
    title,
    when,
    subtitle,
    personalBest ? t('activity.personalBest') : null,
    ...metrics.map((m) => `${m.label} ${m.value}${m.unit ? ` ${m.unit}` : ''}`),
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Card
      onPress={onPress}
      accessibilityLabel={a11y}
      haptic={onPress ? 'tap' : undefined}
      style={[{ gap: space(1) }, style]}
      testID={testID}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space(2) }}>
        <Text variant="headline" numberOfLines={1} style={{ flex: 1 }}>
          {title}
        </Text>
        <Text variant="caption" color="textDim">
          {when}
        </Text>
      </View>
      {line ? (
        <Text variant="caption" color="textDim" numberOfLines={2}>
          {line}
        </Text>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: space(2),
          marginTop: space(1),
        }}
      >
        <View style={{ gap: space(0.5), flexShrink: 1 }}>
          {hero ? (
            <>
              <Text variant="label" color="textDim" numberOfLines={1}>
                {hero.label}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space(1) }}>
                <NumericText
                  value={hero.value}
                  variant="numericM"
                  color={hero.highlight ? 'personalBest' : 'text'}
                />
                {hero.unit ? (
                  <Text variant="caption" color="textDim">
                    {hero.unit}
                  </Text>
                ) : null}
              </View>
            </>
          ) : null}
          {personalBest ? (
            <Badge tone="best" label={t('activity.personalBest')} style={{ marginTop: space(1) }} />
          ) : null}
        </View>
        <View
          style={{
            width: THUMB_W,
            height: THUMB_H,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {trace && trace.length > 1 ? (
            <TraceThumbnail
              points={trace}
              width={THUMB_W}
              height={THUMB_H}
              strokeWidth={3}
              closed
            />
          ) : (
            <Icon name="track" size={32} rawColor={colors.textFaint} />
          )}
        </View>
      </View>
    </Card>
  );
}

export function formatDate(date: number | Date, language: string): string {
  const d = typeof date === 'number' ? new Date(date) : date;
  try {
    return d.toLocaleDateString(language, { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return d.toISOString().slice(0, 10);
  }
}
