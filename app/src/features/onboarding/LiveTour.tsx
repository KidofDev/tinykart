/**
 * Guided tour over Live during the onboarding trial lap (`/live?tour=1`): one bubble at a time
 * (delta, best lap, predicted, sectors, long press to stop) with Next and Skip. Bubbles sit on
 * the screen edges so the lap time is never covered; touches pass through outside the bubble.
 * Renders nothing without `tour=1`, so Live can mount it unconditionally.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { Button, Text, useMotion, useTheme } from '@/design';

export const TOUR_TIPS = ['delta', 'best', 'predicted', 'sectors', 'stop'] as const;
export type TourTip = (typeof TOUR_TIPS)[number];

/** Edge each bubble is pinned to (landscape Live: the lap time is in the middle). */
const PLACEMENT: Record<TourTip, 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight'> = {
  delta: 'topLeft',
  best: 'topRight',
  predicted: 'topRight',
  sectors: 'topLeft',
  stop: 'bottomRight',
};

export function LiveTour({ forceVisible = false }: { forceVisible?: boolean }) {
  const params = useLocalSearchParams<{ tour?: string }>();
  const active = forceVisible || params.tour === '1';
  const { t } = useTranslation('onboarding');
  const theme = useTheme();
  const { reduced } = useMotion();
  const [i, setI] = useState(0);
  const [closed, setClosed] = useState(false);
  if (!active || closed) return null;

  const tip = TOUR_TIPS[i]!;
  const last = i === TOUR_TIPS.length - 1;
  const place = PLACEMENT[tip];
  const pos = {
    position: 'absolute' as const,
    maxWidth: 300,
    ...(place.startsWith('top') ? { top: theme.space(2) } : { bottom: theme.space(16) }),
    ...(place.endsWith('Left') ? { left: theme.space(3) } : { right: theme.space(3) }),
  };

  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
      testID="live-tour"
    >
      <Animated.View
        key={tip}
        entering={reduced ? FadeIn : FadeInDown}
        accessibilityViewIsModal={false}
        accessibilityLiveRegion="polite"
        style={[
          pos,
          {
            padding: theme.space(3),
            gap: theme.space(2),
            borderRadius: theme.radius.lg,
            backgroundColor: theme.colors.surface,
            borderWidth: 2,
            borderColor: theme.colors.accent,
          },
        ]}
        testID={`live-tour-${tip}`}
      >
        <Text variant="label" color="textDim">
          {t('tour.count', { n: i + 1, total: TOUR_TIPS.length })}
        </Text>
        <Text variant="headline" accessibilityRole="header">
          {t(`tour.${tip}.title`)}
        </Text>
        <Text>{t(`tour.${tip}.body`)}</Text>
        <View style={{ flexDirection: 'row', gap: theme.space(2), justifyContent: 'flex-end' }}>
          {!last ? (
            <Button
              label={t('skip')}
              variant="ghost"
              size="sm"
              onPress={() => setClosed(true)}
              testID="live-tour-skip"
            />
          ) : null}
          <Button
            label={last ? t('tour.gotIt') : t('next')}
            size="sm"
            onPress={() => (last ? setClosed(true) : setI(i + 1))}
            testID="live-tour-next"
          />
        </View>
      </Animated.View>
    </View>
  );
}
