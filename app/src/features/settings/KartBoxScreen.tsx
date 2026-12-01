/**
 * KartBox pairing & settings. Simple first: state, battery, guided pairing, disconnect / forget.
 * Technical settings (GPS rate, satellites, motion sensor, firmware update, versions, factory
 * reset) are folded under "Advanced". Texts of the box itself come from the `kartbox` namespace
 * (hardware); screen texts from `settings`.
 */
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GNSS } from '@chrono/kartbox-protocol';

import {
  BatteryIndicator,
  Button,
  Card,
  Chip,
  ListItem,
  Screen,
  SectionHeader,
  Segmented,
  Text,
  Toggle,
  useTheme,
} from '@/design';
import { formatLocaleNumber } from '@/features/common/format';
import { useSettings } from '@/features/common/hooks';
import { useKartBox, useKartBoxScan } from '@/services/ble/hooks';

const CONSTELLATIONS = [
  { bit: GNSS.GPS, key: 'gps' },
  { bit: GNSS.GALILEO, key: 'galileo' },
  { bit: GNSS.BEIDOU, key: 'beidou' },
  { bit: GNSS.GLONASS, key: 'glonass' },
] as const;

export function KartBoxScreen() {
  const { t, i18n } = useTranslation(['settings', 'kartbox']);
  const theme = useTheme();
  const box = useKartBox();
  const scan = useKartBoxScan();
  const [settings, update] = useSettings();
  const [busy, setBusy] = useState<string | null>(null);
  const [advanced, setAdvanced] = useState(false);

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      const code = e instanceof Error ? e.message : 'commandFailed';
      Alert.alert(
        t('kartbox:title'),
        t(`kartbox:errors.${code}`, t('kartbox:errors.commandFailed')),
      );
    } finally {
      setBusy(null);
    }
  };

  const applyRate = (rateHz: 10 | 25, gnssMask = settings.kartbox.gnssMask) =>
    run('rate', async () => {
      await update({ kartbox: { rateHz, gnssMask } });
      if (box.connected) await box.client.setRate(rateHz, gnssMask);
    });

  const toggleConstellation = (bit: number) => {
    const mask = settings.kartbox.gnssMask ^ bit;
    if ((mask & GNSS.ALL) === 0) return; // at least one constellation
    void applyRate(settings.kartbox.rateHz, mask);
  };

  const forget = () =>
    Alert.alert(
      t('kartbox:pairing.forget'),
      t('kartbox:pairing.forgetConfirm', { name: box.name ?? 'KartBox' }),
      [
        { text: t('settings:kartbox.cancel'), style: 'cancel' },
        {
          text: t('kartbox:pairing.forget'),
          style: 'destructive',
          onPress: () => void run('forget', () => box.client.forget()),
        },
      ],
    );

  const factoryReset = () =>
    Alert.alert(t('kartbox:info.factoryReset'), t('kartbox:info.factoryResetConfirm'), [
      { text: t('settings:kartbox.cancel'), style: 'cancel' },
      {
        text: t('kartbox:info.factoryReset'),
        style: 'destructive',
        onPress: () => void run('reset', () => box.client.factoryReset()),
      },
    ]);

  const fw = box.firmware;
  const v1 = (box.protocolVersion ?? 0) >= 1;

  // one error message, shown once (under the pairing button), whichever layer raised it
  const pairError = scan.error ?? box.error;

  return (
    <Screen scroll testID="kartbox-screen">
      <Card testID="kartbox-status">
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <View style={{ flex: 1, gap: theme.space(1) }}>
            <Text variant="headline">{box.name ?? t('kartbox:title')}</Text>
            <Text color="textDim" testID="kartbox-state">
              {t(`kartbox:state.${box.state}`)}
              {box.state === 'reconnecting'
                ? ` · ${t('kartbox:pairing.autoReconnect', { attempt: box.reconnectAttempt })}`
                : ''}
            </Text>
          </View>
          {box.status ? (
            <BatteryIndicator
              pct={box.status.batteryPct}
              charging={box.status.charging}
              showPercent
              testID="kartbox-battery"
            />
          ) : null}
        </View>
        {box.lowBattery && box.status ? (
          <Text color="warning">{t('kartbox:battery.low', { pct: box.status.batteryPct })}</Text>
        ) : null}
        {box.error && box.connected ? (
          <Text color="danger">{t(`kartbox:errors.${box.error}`)}</Text>
        ) : null}
        {box.connected && fw.path !== 'upToDate' ? (
          <Button
            label={t('settings:kartbox.updateAvailable', { latest: fw.latest })}
            variant="ghost"
            size="sm"
            icon="arrowUp"
            onPress={() => setAdvanced(true)}
            testID="kartbox-update-hint"
          />
        ) : null}
      </Card>

      {!box.connected ? (
        <>
          <SectionHeader title={t('kartbox:pairing.title')} />
          <Text color="textDim">{t('kartbox:pairing.hint')}</Text>
          <Button
            label={scan.scanning ? t('kartbox:pairing.stop') : t('kartbox:pairing.scan')}
            icon="bluetooth"
            block
            onPress={() => (scan.scanning ? scan.stop() : void scan.start())}
            testID="kartbox-scan"
          />
          {scan.scanning ? <Text color="textDim">{t('kartbox:pairing.searching')}</Text> : null}
          {pairError ? (
            <Text color="danger" testID="kartbox-error">
              {t(`kartbox:errors.${pairError}`)}
            </Text>
          ) : null}
          {!scan.scanning && scan.devices.length === 0 && !pairError ? (
            <Text variant="caption" color="textDim">
              {t('settings:kartbox.scanIdle')}
            </Text>
          ) : null}
          <View style={{ gap: theme.space(1) }}>
            {scan.devices.map((d) => (
              <ListItem
                key={d.id}
                title={d.name}
                subtitle={
                  d.rssi != null ? t('kartbox:pairing.signal', { rssi: d.rssi }) : undefined
                }
                icon="box"
                right={
                  <Button
                    label={t('kartbox:pairing.connect')}
                    size="sm"
                    loading={busy === d.id}
                    disabled={busy != null && busy !== d.id}
                    accessibilityLabel={`${t('kartbox:pairing.connect')} ${d.name}`}
                    onPress={() =>
                      void run(d.id, async () => {
                        scan.stop();
                        await box.client.connect(d.id);
                        const k = settings.kartbox;
                        await box.client.setRate(k.rateHz, k.gnssMask).catch(() => {});
                      })
                    }
                    testID={`kartbox-device-${d.id}`}
                  />
                }
              />
            ))}
          </View>
        </>
      ) : (
        <>
          <View style={{ gap: theme.space(1) }}>
            <ListItem
              title={t('kartbox:pairing.disconnect')}
              icon="bluetooth"
              onPress={() => void run('disconnect', () => box.client.disconnect())}
              testID="kartbox-disconnect"
            />
          </View>
          <Card padding={0}>
            <ListItem
              title={t('settings:kartbox.advanced')}
              subtitle={t('settings:kartbox.advancedHint')}
              icon={advanced ? 'chevronUp' : 'gear'}
              onPress={() => setAdvanced((a) => !a)}
              testID="kartbox-advanced"
            />
          </Card>
          {advanced ? (
            <View style={{ gap: theme.space(4) }} testID="kartbox-advanced-panel">
              <SectionHeader title={t('settings:kartbox.gps')} />
              <Card>
                <Text variant="label" color="textDim">
                  {t('settings:kartbox.rate')}
                </Text>
                <Segmented<'10' | '25'>
                  value={String(settings.kartbox.rateHz) as '10' | '25'}
                  onChange={(v) => void applyRate(v === '10' ? 10 : 25)}
                  accessibilityLabel={t('settings:kartbox.rate')}
                  options={[
                    { value: '10', label: t('kartbox:info.rate', { hz: 10 }) },
                    { value: '25', label: t('kartbox:info.rate', { hz: 25 }) },
                  ]}
                  testID="kartbox-rate"
                />
                <Text variant="caption" color="textDim">
                  {t('settings:kartbox.rateHint')}
                </Text>
                <Text variant="label" color="textDim">
                  {t('kartbox:info.constellations')}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space(2) }}>
                  {CONSTELLATIONS.map((c) => (
                    <Chip
                      key={c.key}
                      label={t(`kartbox:info.${c.key}`)}
                      selected={(settings.kartbox.gnssMask & c.bit) !== 0}
                      onPress={() => toggleConstellation(c.bit)}
                      testID={`kartbox-gnss-${c.key}`}
                    />
                  ))}
                </View>
                {box.info?.features.imu ? (
                  <Toggle
                    label={t('kartbox:info.imu')}
                    value={settings.kartbox.imu}
                    onValueChange={(v) =>
                      void run('imu', async () => {
                        await update({ kartbox: { imu: v } });
                        await box.client.setImu(v);
                      })
                    }
                    testID="kartbox-imu"
                  />
                ) : null}
              </Card>

              <SectionHeader title={t('kartbox:dfu.title')} />
              <Card testID="kartbox-firmware">
                {fw.path === 'upToDate' ? (
                  <Text>{t('kartbox:dfu.upToDate', { version: fw.current ?? fw.latest })}</Text>
                ) : (
                  <>
                    <Text>
                      {fw.current
                        ? t('kartbox:dfu.available', { latest: fw.latest, current: fw.current })
                        : t('kartbox:dfu.availableLegacy', { latest: fw.latest })}
                    </Text>
                    {fw.steps.map((k, i) => (
                      <Text key={k} color="textDim">{`${i + 1}. ${t(`kartbox:${k}`)}`}</Text>
                    ))}
                    {fw.path === 'ota' ? (
                      <Button
                        label={t('kartbox:dfu.enter')}
                        variant="secondary"
                        loading={busy === 'dfu'}
                        onPress={() =>
                          void run('dfu', async () => {
                            await box.client.enterDfu();
                            Alert.alert(t('kartbox:dfu.title'), t('kartbox:dfu.entered'));
                          })
                        }
                        testID="kartbox-dfu"
                      />
                    ) : null}
                  </>
                )}
              </Card>
              <Card style={{ gap: theme.space(1) }} testID="kartbox-versions">
                {box.info ? (
                  <>
                    <Text color="textDim">
                      {t('kartbox:info.firmware', {
                        version: `${box.info.firmware.major}.${box.info.firmware.minor}.${box.info.firmware.patch}`,
                      })}
                      {' · '}
                      {t('kartbox:info.hardware', { rev: box.info.hardwareRev })}
                    </Text>
                    <Text color="textDim">
                      {t('kartbox:info.protocol', { version: box.info.protocolVersion })}
                    </Text>
                  </>
                ) : (
                  <Text color="textDim">{t('kartbox:info.legacy')}</Text>
                )}
                {box.status ? (
                  <Text color="textDim">
                    {t('kartbox:battery.voltage', {
                      volts: formatLocaleNumber(box.status.batteryMv / 1000, 2, i18n.language),
                    })}
                    {box.status.charging ? ` · ${t('kartbox:battery.charging')}` : ''}
                  </Text>
                ) : null}
              </Card>
              {v1 ? (
                <ListItem
                  title={t('kartbox:info.factoryReset')}
                  icon="warning"
                  onPress={factoryReset}
                  testID="kartbox-factory-reset"
                />
              ) : null}
            </View>
          ) : null}
        </>
      )}
      {box.deviceId ? (
        <ListItem
          title={t('kartbox:pairing.forget')}
          icon="trash"
          destructive
          onPress={forget}
          testID="kartbox-forget"
        />
      ) : null}
    </Screen>
  );
}
