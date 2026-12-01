import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '../theme';
import type { TraceInputPoint } from '../trace';
import { Card } from './Card';
import { Badge } from './Badge';
import { Icon } from './Icon';
import { Metric } from './Metric';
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
  /** Exactly three key figures (best lap, laps, top speed…). */
  metrics: readonly [ActivityMetric, ActivityMetric, ActivityMetric];
  /** Shows the record badge. */
  personalBest?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const THUMB = 76;

/** Feed card: trace miniature + title + date + 3 key figures. One tap opens the session. */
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
  const { colors, radius, space } = useTheme();
  const { t, i18n } = useTranslation('common');
  const when = formatDate(date, i18n.language);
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
      style={style}
      testID={testID}
    >
      <View style={{ flexDirection: 'row', gap: space(3), alignItems: 'center' }}>
        <View
          style={{
            width: THUMB,
            height: THUMB,
            borderRadius: radius.md,
            backgroundColor: colors.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {trace && trace.length > 1 ? (
            <TraceThumbnail points={trace} width={THUMB} height={THUMB} strokeWidth={2.5} closed />
          ) : (
            <Icon name="track" size={32} color="textFaint" />
          )}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
            <Text variant="headline" numberOfLines={1} style={{ flexShrink: 1 }}>
              {title}
            </Text>
          </View>
          <Text variant="caption" color="textDim" numberOfLines={1}>
            {subtitle ? `${when} · ${subtitle}` : when}
          </Text>
          {personalBest ? (
            <Badge tone="best" label={t('activity.personalBest')} style={{ marginTop: space(1) }} />
          ) : null}
        </View>
      </View>
      <View
        style={{
          flexDirection: 'row',
          marginTop: space(4),
          paddingTop: space(3),
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        {metrics.map((m, i) => (
          <Metric
            key={i}
            label={m.label}
            value={m.value}
            unit={m.unit}
            size="S"
            color={m.highlight ? 'personalBest' : 'text'}
            style={{ flex: 1 }}
          />
        ))}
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
