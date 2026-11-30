/**
 * First launch: 3 intro screens, source choice, then an explanation before each system
 * permission (foreground location, Bluetooth if KartBox, background location only if the user
 * turns on "keep timing with the screen off"). Language = system (changeable in settings).
 */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import {
  BrandMark,
  Button,
  Card,
  Icon,
  Screen,
  Text,
  Toggle,
  useTheme,
  type IconName,
} from '@/design';
import { useServices, useSettings } from '@/features/common/hooks';
import { PermissionExplainer } from '@/features/permissions/PermissionExplainer';
import {
  requestBackgroundLocation,
  requestForegroundLocation,
} from '@/features/permissions/permissions';

type Source = 'kartbox' | 'phone' | 'skip';
type Step = 'intro' | 'source' | 'location' | 'bluetooth' | 'screenOff' | 'background';

const SLIDES: readonly { icon: IconName; key: string }[] = [
  { icon: 'chrono', key: 'slide1' },
  { icon: 'box', key: 'slide2' },
  { icon: 'chart', key: 'slide3' },
];

export function OnboardingScreen() {
  const { t } = useTranslation('onboarding');
  const theme = useTheme();
  const s = useServices();
  const [, update] = useSettings();
  const [step, setStep] = useState<Step>('intro');
  const [slide, setSlide] = useState(0);
  const [source, setSource] = useState<Source>('phone');
  const [busy, setBusy] = useState(false);
  const [screenOff, setScreenOff] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const finish = async (opts: { background?: boolean; pair?: boolean } = {}) => {
    await update({
      onboardingDone: true,
      preferredSource: source === 'phone' ? 'phone' : 'kartbox',
      backgroundTracking: opts.background ?? false,
    });
    router.replace('/');
    if (opts.pair) router.push('/kartbox');
  };

  const afterLocation = () => setStep(source === 'kartbox' ? 'bluetooth' : 'screenOff');

  let body: React.ReactNode;
  if (step === 'intro') {
    const sl = SLIDES[slide]!;
    body = (
      <View style={{ flex: 1, justifyContent: 'space-between', gap: theme.space(6) }}>
        <View style={{ alignItems: 'center', gap: theme.space(4), marginTop: theme.space(8) }}>
          {slide === 0 ? (
            <BrandMark size={88} tile />
          ) : (
            <Icon name={sl.icon} size={72} color="accent" />
          )}
          <Text variant="display" align="center" accessibilityRole="header">
            {t(`${sl.key}.title`)}
          </Text>
          <Text align="center" color="textDim">
            {t(`${sl.key}.body`)}
          </Text>
        </View>
        <View style={{ gap: theme.space(3) }}>
          <View
            style={{ flexDirection: 'row', justifyContent: 'center', gap: theme.space(2) }}
            accessibilityLabel={t('progress', { n: slide + 1, total: SLIDES.length })}
            accessible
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
            label={slide < SLIDES.length - 1 ? t('next') : t('start')}
            block
            size="lg"
            onPress={() => (slide < SLIDES.length - 1 ? setSlide(slide + 1) : setStep('source'))}
            testID="onboarding-next"
          />
          {slide < SLIDES.length - 1 ? (
            <Button
              label={t('skipIntro')}
              variant="ghost"
              block
              onPress={() => setStep('source')}
              testID="onboarding-skip-intro"
            />
          ) : null}
        </View>
      </View>
    );
  } else if (step === 'source') {
    const opt = (value: Source, icon: IconName) => {
      const checked = source === value;
      return (
        <Pressable
          onPress={() => setSource(value)}
          accessibilityRole="radio"
          accessibilityState={{ checked }}
          accessibilityLabel={`${t(`source.${value}.title`)}. ${t(`source.${value}.body`)}`}
          testID={`onboarding-source-${value}`}
          style={({ pressed }) => ({
            minHeight: theme.hitSlop,
            padding: theme.space(4),
            borderRadius: theme.radius.lg,
            borderWidth: checked ? 2 : 1,
            borderColor: checked ? theme.colors.accent : theme.colors.border,
            backgroundColor: pressed
              ? theme.colors.pressed
              : checked
                ? theme.colors.surface
                : theme.colors.bg,
          })}
        >
          <View style={{ flexDirection: 'row', gap: theme.space(3), alignItems: 'center' }}>
            <Icon name={icon} size={28} color={checked ? 'accent' : 'textDim'} />
            <View style={{ flex: 1 }}>
              <Text variant="headline">{t(`source.${value}.title`)}</Text>
              <Text color="textDim">{t(`source.${value}.body`)}</Text>
            </View>
            {checked ? <Icon name="check" color="accent" /> : null}
          </View>
        </Pressable>
      );
    };
    body = (
      <View style={{ gap: theme.space(4) }}>
        <Text variant="title" accessibilityRole="header">
          {t('source.title')}
        </Text>
        {opt('kartbox', 'box')}
        {opt('phone', 'gps')}
        {opt('skip', 'chevronRight')}
        <Button
          label={t('next')}
          block
          size="lg"
          onPress={() => (source === 'skip' ? void finish() : setStep('location'))}
          testID="onboarding-source-next"
        />
      </View>
    );
  } else if (step === 'location') {
    body = (
      <PermissionExplainer
        icon="gps"
        title={t('location.title')}
        points={[
          { icon: 'chrono', text: t('location.why') },
          {
            icon: 'info',
            text: t(source === 'kartbox' ? 'location.whenKartbox' : 'location.when'),
          },
          { icon: 'check', text: t('location.local') },
        ]}
        primary={t('location.allow')}
        onPrimary={() => {
          setBusy(true);
          void requestForegroundLocation().then((r) => {
            setBusy(false);
            setNote(r === 'granted' ? null : t('location.denied'));
            afterLocation();
          });
        }}
        secondary={t('later')}
        onSecondary={afterLocation}
        busy={busy}
        testID="onboarding-location"
      />
    );
  } else if (step === 'bluetooth') {
    body = (
      <PermissionExplainer
        icon="bluetooth"
        title={t('bluetooth.title')}
        points={[
          { icon: 'box', text: t('bluetooth.why') },
          { icon: 'info', text: t('bluetooth.when') },
          { icon: 'check', text: t('bluetooth.local') },
        ]}
        primary={t('bluetooth.allow')}
        onPrimary={() => {
          setBusy(true);
          void s.kartbox
            .ensureReady()
            .catch(() => false)
            .then((ok) => {
              setBusy(false);
              setNote(ok ? null : t('bluetooth.denied'));
              setStep('screenOff');
            });
        }}
        secondary={t('later')}
        onSecondary={() => setStep('screenOff')}
        busy={busy}
        testID="onboarding-bluetooth"
      />
    );
  } else if (step === 'screenOff') {
    body = (
      <View style={{ gap: theme.space(5) }}>
        <Text variant="title" accessibilityRole="header">
          {t('screenOff.title')}
        </Text>
        <Text color="textDim">{t('screenOff.body')}</Text>
        <Card>
          <Toggle
            label={t('screenOff.toggle')}
            value={screenOff}
            onValueChange={setScreenOff}
            testID="onboarding-screen-off"
          />
        </Card>
        <Text variant="caption" color="textDim">
          {t('screenOff.hint')}
        </Text>
        <Button
          label={screenOff ? t('next') : t('finish')}
          block
          size="lg"
          onPress={() =>
            screenOff ? setStep('background') : void finish({ pair: source === 'kartbox' })
          }
          testID="onboarding-finish"
        />
      </View>
    );
  } else {
    body = (
      <PermissionExplainer
        icon="gps"
        title={t('background.heading')}
        points={[
          { icon: 'chrono', text: t('background.why') },
          { icon: 'info', text: t('background.when') },
          { icon: 'check', text: t('background.local') },
          { icon: 'settings', text: t('background.how') },
        ]}
        primary={t('background.allow')}
        onPrimary={() => {
          setBusy(true);
          void requestBackgroundLocation().then((r) => {
            setBusy(false);
            void finish({ background: r === 'granted', pair: source === 'kartbox' });
          });
        }}
        secondary={t('background.later')}
        onSecondary={() => void finish({ pair: source === 'kartbox' })}
        busy={busy}
        testID="onboarding-background"
      />
    );
  }

  return (
    <Screen
      scroll={step !== 'intro'}
      edges={['top', 'bottom', 'left', 'right']}
      testID="onboarding-screen"
    >
      {note ? (
        <Text color="warning" testID="onboarding-note">
          {note}
        </Text>
      ) : null}
      {body}
    </Screen>
  );
}
