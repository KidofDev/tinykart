/**
 * First launch (8 steps) and "what's new" for existing users. The run lives in the pure machine
 * (`machine.ts`) and is persisted after every transition, so a killed app resumes at the same
 * step. `/onboarding?replay=1` replays the full run without touching any data.
 * Progress ("Step 3 of 8"), Back and Skip are always visible (except Back on the first step and
 * Skip on the recap).
 */
import { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn, SlideInRight } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import {
  Button,
  IconButton,
  Screen,
  SegmentedGauge,
  Skeleton,
  Text,
  useMotion,
  useTheme,
} from '@/design';
import { AuthPanel } from '@/features/auth/AuthPanel';
import { useServices, useSettings } from '@/features/common/hooks';
import type { OnboardingState } from '@/services/contracts';

import { isFirst, WHATS_NEW_VERSION } from './machine';
import { DoneStep } from './steps/DoneStep';
import { HardwareStep } from './steps/HardwareStep';
import { PermissionsStep } from './steps/PermissionsStep';
import { ProfileStep } from './steps/ProfileStep';
import { TrackStep } from './steps/TrackStep';
import { TrialStep } from './steps/TrialStep';
import { WelcomeStep } from './steps/WelcomeStep';
import { WhatsNewStep } from './steps/WhatsNewStep';
import { useOnboardingRun } from './useOnboardingRun';

/** Import screen of the account feature (auth agent), opened after signing up from "what's new". */
export const ACCOUNT_IMPORT_ROUTE = '/account/import';
/** Route to replay the presentation (Settings → "Replay the introduction"). */
export const ONBOARDING_REPLAY_ROUTE = '/onboarding?replay=1';

export function OnboardingScreen({ replay = false }: { replay?: boolean }) {
  const { t } = useTranslation('onboarding');
  const theme = useTheme();
  const { reduced } = useMotion();
  const s = useServices();
  const [settings, update] = useSettings();
  const run = useOnboardingRun(s.repos.settings, replay);
  const [busy, setBusy] = useState(false);
  const st = run.state;

  // nothing to show: mark "what's new" as seen (no redirect loop) and go home
  useEffect(() => {
    if (!run.none) return;
    void (async () => {
      if (settings.whatsNewSeen !== WHATS_NEW_VERSION)
        await update({ whatsNewSeen: WHATS_NEW_VERSION });
      router.replace('/');
    })();
  }, [run.none, settings.whatsNewSeen, update]);

  // Android back = previous step (leaves the screen only from the first one)
  const canGoBack = st != null && !isFirst(st, run.env);
  useEffect(() => {
    if (!canGoBack) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      void run.back();
      return true;
    });
    return () => sub.remove();
  }, [canGoBack, run]);

  /** Ends the run, writes the settings that close the onboarding, then navigates. */
  const complete = async (to: 'home' | 'live' | 'import') => {
    if (!st) return;
    setBusy(true);
    try {
      const done: OnboardingState = await run.finish();
      await update(
        done.mode === 'full'
          ? { onboardingDone: true, whatsNewSeen: WHATS_NEW_VERSION }
          : { whatsNewSeen: WHATS_NEW_VERSION },
      );
    } finally {
      setBusy(false);
    }
    router.replace('/');
    if (to === 'live') {
      const trackId = st.data.trackId;
      router.push(trackId ? { pathname: '/live', params: { trackId } } : '/live');
    } else if (to === 'import') {
      router.push(ACCOUNT_IMPORT_ROUTE);
    }
  };

  if (!st) {
    return (
      <Screen edges={['top', 'bottom', 'left', 'right']} testID="onboarding-screen">
        <View style={{ gap: theme.space(4), paddingTop: theme.space(8) }}>
          <Skeleton height={8} />
          <Skeleton height={200} />
          <Skeleton height={56} />
        </View>
      </Screen>
    );
  }

  const whatsNew = st.mode === 'whatsNew';
  const step = st.step;

  let body: React.ReactNode;
  if (whatsNew && step === 'welcome') {
    body = (
      <WhatsNewStep
        busy={busy}
        onAccount={() => void run.next()}
        onClose={() => void complete('home')}
      />
    );
  } else if (whatsNew) {
    body = (
      <AuthPanel
        context="onboarding"
        testID="onboarding-account"
        onDone={(r) => void complete(r === 'signedIn' ? 'import' : 'home')}
      />
    );
  } else if (step === 'welcome') {
    body = <WelcomeStep onStart={() => void run.next()} />;
  } else if (step === 'account') {
    body = (
      <View style={{ gap: theme.space(4) }}>
        <Text variant="title" accessibilityRole="header">
          {t('account.title')}
        </Text>
        <Text color="textDim">{t('account.body')}</Text>
        <AuthPanel
          context="onboarding"
          testID="onboarding-account"
          onDone={(r) => void (r === 'signedIn' ? run.next() : run.skip())}
        />
      </View>
    );
  } else if (step === 'profile') {
    body = <ProfileStep onDone={() => void run.next()} />;
  } else if (step === 'permissions') {
    body = <PermissionsStep source={st.data.source} onDone={() => void run.next()} />;
  } else if (step === 'hardware') {
    body = (
      <HardwareStep
        initialSource={st.data.source}
        onDone={(source) => void run.next({ source })}
        onSkip={() => void run.skip()}
      />
    );
  } else if (step === 'track') {
    body = (
      <TrackStep selectedId={st.data.trackId} onDone={(trackId) => void run.next({ trackId })} />
    );
  } else if (step === 'trial') {
    body = (
      <TrialStep
        done={st.data.trialDone === true}
        onLaunched={() => run.setData({ trialDone: true })}
        onDone={() => void run.next()}
      />
    );
  } else {
    body = (
      <DoneStep
        state={st}
        busy={busy}
        onEdit={(target) => void run.goTo(target)}
        onLaunch={() => void complete('live')}
        onHome={() => void complete('home')}
      />
    );
  }

  const showSkip = step !== 'done' && !(whatsNew && step === 'welcome');
  const progressLabel = t('progress', { n: run.progress.index, total: run.progress.total });

  const header = (
    <View style={{ gap: theme.space(2), paddingTop: theme.space(2) }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          minHeight: theme.hitSlop,
        }}
      >
        {canGoBack ? (
          <IconButton
            icon="chevronLeft"
            accessibilityLabel={t('back')}
            onPress={() => void run.back()}
            testID="onboarding-back"
          />
        ) : (
          <View style={{ width: theme.hitSlop }} />
        )}
        <View style={{ flex: 1 }} />
        {showSkip ? (
          <Button
            label={t('skip')}
            variant="ghost"
            size="sm"
            accessibilityHint={t('skipHint')}
            onPress={() => void (whatsNew ? complete('home') : run.skip())}
            testID="onboarding-skip"
          />
        ) : (
          <View style={{ width: theme.hitSlop }} />
        )}
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: theme.space(3),
        }}
      >
        <Text
          variant="label"
          color="textDim"
          accessibilityLiveRegion="polite"
          accessibilityLabel={progressLabel}
          testID="onboarding-progress"
        >
          {progressLabel}
        </Text>
        <SegmentedGauge
          value={run.progress.index / run.progress.total}
          segments={run.progress.total}
          off="textFaint"
          height={8}
          tickWidth={8}
          accessibilityLabel={progressLabel}
          valueText={progressLabel}
        />
      </View>
    </View>
  );

  const animated = (
    <Animated.View
      key={`${st.mode}-${step}`}
      entering={reduced ? FadeIn : SlideInRight}
      style={step === 'welcome' && !whatsNew ? { flex: 1 } : undefined}
    >
      {body}
    </Animated.View>
  );

  return (
    <Screen
      scroll={step !== 'welcome' || whatsNew}
      edges={['top', 'bottom', 'left', 'right']}
      testID="onboarding-screen"
    >
      {header}
      {step === 'welcome' && !whatsNew ? (
        <View style={{ flex: 1, marginTop: theme.space(2) }}>{animated}</View>
      ) : (
        <View style={{ marginTop: theme.space(4) }}>{animated}</View>
      )}
    </Screen>
  );
}
