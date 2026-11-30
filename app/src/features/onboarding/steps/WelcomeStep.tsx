/**
 * Step 1 — three welcome slides (precise timing, analysis, progression) with animated original
 * illustrations and a light parallax while swiping. "Start" is always visible.
 */
import { useState } from 'react';
import {
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { Button, Text, useMotion, useTheme } from '@/design';

import { WelcomeArt, type WelcomeArtKind } from '../Illustrations';

const SLIDES: readonly { art: WelcomeArtKind; key: string }[] = [
  { art: 'chrono', key: 'welcome.slide1' },
  { art: 'analysis', key: 'welcome.slide2' },
  { art: 'progress', key: 'welcome.slide3' },
];

function Slide({
  index,
  width,
  scrollX,
  art,
  k,
}: {
  index: number;
  width: number;
  scrollX: SharedValue<number>;
  art: WelcomeArtKind;
  k: string;
}) {
  const { t } = useTranslation('onboarding');
  const theme = useTheme();
  const { reduced } = useMotion();
  const range = [(index - 1) * width, index * width, (index + 1) * width];
  // illustration moves faster than the page (parallax); Reduce Motion: fade only
  const artStyle = useAnimatedStyle(() => {
    const x = scrollX.get();
    const opacity = interpolate(x, range, [0.2, 1, 0.2], Extrapolation.CLAMP);
    if (reduced) return { opacity };
    return {
      opacity,
      transform: [
        {
          translateX: interpolate(x, range, [width * 0.35, 0, -width * 0.35], Extrapolation.CLAMP),
        },
      ],
    };
  });
  return (
    <View
      style={{
        width,
        paddingHorizontal: theme.space(6),
        alignItems: 'center',
        gap: theme.space(4),
      }}
      testID={`onboarding-slide-${index + 1}`}
    >
      <Animated.View style={artStyle}>
        <WelcomeArt kind={art} size={Math.min(220, width * 0.55)} />
      </Animated.View>
      <Text variant="display" align="center" accessibilityRole="header">
        {t(`${k}.title`)}
      </Text>
      <Text align="center" color="textDim">
        {t(`${k}.body`)}
      </Text>
    </View>
  );
}

export function WelcomeStep({ onStart }: { onStart: () => void }) {
  const { t } = useTranslation('onboarding');
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const [slide, setSlide] = useState(0);
  const scrollX = useSharedValue(0);
  const ref = useAnimatedRef<Animated.ScrollView>();
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.set(e.contentOffset.x);
  });
  const last = slide === SLIDES.length - 1;

  const goToSlide = (i: number) => {
    setSlide(i);
    scrollX.set(i * width);
    ref.current?.scrollTo({ x: i * width, animated: true });
  };

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width));
    setSlide(Math.max(0, Math.min(SLIDES.length - 1, i)));
  };

  return (
    <View style={{ flex: 1, justifyContent: 'space-between' }}>
      <Animated.ScrollView
        ref={ref}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={onMomentumEnd}
        style={{ flexGrow: 0, marginHorizontal: -theme.space(4) }}
        contentContainerStyle={{ alignItems: 'center', paddingTop: theme.space(4) }}
        testID="onboarding-slides"
      >
        {SLIDES.map((s, i) => (
          <Slide key={s.key} index={i} width={width} scrollX={scrollX} art={s.art} k={s.key} />
        ))}
      </Animated.ScrollView>
      <View style={{ gap: theme.space(3), paddingBottom: theme.space(2) }}>
        <View
          style={{ flexDirection: 'row', justifyContent: 'center', gap: theme.space(2) }}
          accessible
          accessibilityLabel={t('slideProgress', { n: slide + 1, total: SLIDES.length })}
        >
          {SLIDES.map((x, i) => (
            <View
              key={x.key}
              style={{
                width: i === slide ? 20 : 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: i === slide ? theme.colors.accent : theme.colors.border,
              }}
            />
          ))}
        </View>
        <Button
          label={last ? t('start') : t('next')}
          block
          size="lg"
          onPress={() => (last ? onStart() : goToSlide(slide + 1))}
          testID="onboarding-next"
        />
        {!last ? (
          <Button
            label={t('start')}
            variant="ghost"
            block
            onPress={onStart}
            testID="onboarding-skip-intro"
          />
        ) : null}
      </View>
    </View>
  );
}
