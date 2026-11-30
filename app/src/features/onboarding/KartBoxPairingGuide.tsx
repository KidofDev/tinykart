/**
 * Guided, animated KartBox pairing (reusable: onboarding step 5 and the KartBox screen).
 * Switch on → bring closer → detected → connected → battery, with radio waves while searching.
 * Every failure says what happened and what to do; Bluetooth refused → open the phone settings.
 */
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { BatteryIndicator, Button, Card, Icon, ListItem, Text, useTheme } from '@/design';
import { useServices } from '@/features/common/hooks';

import { RadioWaves } from './Illustrations';
import { milestonesReached, PAIRING_INITIAL, PAIRING_MILESTONES, pairingReducer } from './pairing';

export const PAIRING_SCAN_MS = 15000;

export interface PairingResult {
  boxId: string;
  batteryPct: number | null;
}

export interface KartBoxPairingGuideProps {
  /** called with the paired box, or null when the pilot gives up ("later") */
  onDone: (result: PairingResult | null) => void;
  /** label of the final button (default "Continue") */
  doneLabel?: string;
  testID?: string;
}

export function KartBoxPairingGuide({
  onDone,
  doneLabel,
  testID = 'pairing',
}: KartBoxPairingGuideProps) {
  const { t } = useTranslation('onboarding');
  const theme = useTheme();
  const { kartbox } = useServices();
  const [st, dispatch] = useReducer(pairingReducer, PAIRING_INITIAL);
  const stopScan = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearScan = useCallback(() => {
    stopScan.current?.();
    stopScan.current = null;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => clearScan, [clearScan]);

  // battery from the box once connected
  useEffect(() => {
    if (st.phase !== 'connected' && st.phase !== 'ready') return;
    return kartbox.onStatus((s) =>
      dispatch({ type: 'battery', pct: s.batteryPct, charging: s.charging }),
    );
  }, [st.phase, kartbox]);

  const search = async () => {
    clearScan();
    let ok = false;
    try {
      ok = await kartbox.ensureReady();
    } catch {
      ok = false;
    }
    if (!ok) {
      dispatch({ type: 'denied' });
      return;
    }
    dispatch({ type: 'scanStarted' });
    try {
      stopScan.current = kartbox.scan((box) => dispatch({ type: 'found', box }), PAIRING_SCAN_MS);
    } catch {
      dispatch({ type: 'failed' });
      return;
    }
    timer.current = setTimeout(() => dispatch({ type: 'scanTimeout' }), PAIRING_SCAN_MS);
  };

  const connect = async (id: string) => {
    clearScan();
    dispatch({ type: 'connect', id });
    try {
      await kartbox.connect(id);
      dispatch({ type: 'connected' });
    } catch {
      dispatch({ type: 'failed' });
    }
  };

  const reached = milestonesReached(st.phase);
  const searching = st.phase === 'scanning' || st.phase === 'found' || st.phase === 'connecting';
  const linked = st.phase === 'connected' || st.phase === 'ready';

  const titleKey =
    st.phase === 'intro'
      ? 'pairing.introTitle'
      : st.phase === 'denied'
        ? 'pairing.deniedTitle'
        : st.phase === 'scanning'
          ? 'pairing.scanningTitle'
          : st.phase === 'notFound'
            ? 'pairing.notFoundTitle'
            : st.phase === 'found'
              ? 'pairing.foundTitle'
              : st.phase === 'connecting'
                ? 'pairing.connectingTitle'
                : st.phase === 'failed'
                  ? 'pairing.failedTitle'
                  : 'pairing.connectedTitle';

  return (
    <View style={{ gap: theme.space(4) }} testID={testID}>
      <View style={{ alignItems: 'center', gap: theme.space(2) }}>
        <RadioWaves active={searching} connected={linked} />
        <Text
          variant="title"
          align="center"
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          testID={`${testID}-title`}
        >
          {t(titleKey)}
        </Text>
      </View>

      {/* the five milestones, ticked as they are reached */}
      <Card>
        {PAIRING_MILESTONES.map((m, i) => {
          const done = i < reached;
          return (
            <View
              key={m}
              accessible
              accessibilityLabel={`${t(`pairing.milestone.${m}`)}${done ? `, ${t('pairing.done')}` : ''}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space(3) }}
              testID={`${testID}-milestone-${m}`}
            >
              <Icon
                name={done ? 'check' : 'chevronRight'}
                size={20}
                color={done ? 'faster' : 'textDim'}
              />
              <Text color={done ? 'text' : 'textDim'} style={{ flex: 1 }}>
                {t(`pairing.milestone.${m}`)}
              </Text>
            </View>
          );
        })}
      </Card>

      {st.phase === 'intro' ? (
        <>
          <Text color="textDim">{t('pairing.introBody')}</Text>
          <Text variant="caption" color="textDim">
            {t('bluetooth.why')}
          </Text>
          <Button
            label={t('pairing.search')}
            icon="bluetooth"
            block
            size="lg"
            onPress={() => void search()}
            testID={`${testID}-search`}
          />
        </>
      ) : null}

      {st.phase === 'denied' ? (
        <>
          <Text testID={`${testID}-denied`}>{t('pairing.deniedBody')}</Text>
          <Button
            label={t('openSettings')}
            icon="settings"
            variant="secondary"
            block
            onPress={() => void Linking.openSettings()}
            testID={`${testID}-settings`}
          />
          <Button
            label={t('pairing.retry')}
            block
            onPress={() => void search()}
            testID={`${testID}-retry`}
          />
        </>
      ) : null}

      {st.phase === 'scanning' ? <Text color="textDim">{t('pairing.scanningBody')}</Text> : null}

      {st.phase === 'notFound' ? (
        <>
          <Text testID={`${testID}-not-found`}>{t('pairing.notFoundBody')}</Text>
          <Button
            label={t('pairing.retry')}
            block
            onPress={() => void search()}
            testID={`${testID}-retry`}
          />
        </>
      ) : null}

      {st.phase === 'found' ? (
        <Card padding={0}>
          {st.boxes.map((b) => (
            <ListItem
              key={b.id}
              title={b.name}
              subtitle={t('pairing.tapToConnect')}
              icon="box"
              onPress={() => void connect(b.id)}
              testID={`${testID}-box-${b.id}`}
            />
          ))}
        </Card>
      ) : null}

      {st.phase === 'failed' ? (
        <>
          <Text testID={`${testID}-failed`}>{t('pairing.failedBody')}</Text>
          <Button
            label={t('pairing.retry')}
            block
            onPress={() => void search()}
            testID={`${testID}-retry`}
          />
        </>
      ) : null}

      {linked ? (
        <>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space(3) }}
            accessible
            accessibilityLabel={
              st.batteryPct == null
                ? t('pairing.batteryWaiting')
                : t('pairing.battery', { pct: st.batteryPct })
            }
          >
            <BatteryIndicator
              pct={st.batteryPct}
              charging={st.charging}
              testID={`${testID}-battery`}
            />
            <Text color="textDim">
              {st.batteryPct == null
                ? t('pairing.batteryWaiting')
                : t('pairing.battery', { pct: st.batteryPct })}
            </Text>
          </View>
          <Button
            label={doneLabel ?? t('next')}
            block
            size="lg"
            onPress={() => onDone({ boxId: st.boxId ?? '', batteryPct: st.batteryPct })}
            testID={`${testID}-done`}
          />
        </>
      ) : (
        <Button
          label={t('pairing.later')}
          variant="ghost"
          block
          onPress={() => {
            clearScan();
            onDone(null);
          }}
          testID={`${testID}-later`}
        />
      )}
    </View>
  );
}
