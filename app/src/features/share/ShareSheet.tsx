/** Share image: renders the design ShareCard, captures it (view-shot) and opens the share sheet. */
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, View, useWindowDimensions } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { useTranslation } from 'react-i18next';

import type { LatLon } from '@chrono/timing-core';

import { Button, Sheet, ShareCard, useTheme } from '@/design';

import { shareImage } from './actions';

export interface ShareData {
  trackName: string;
  date: number;
  bestLapMs: number | null;
  trace?: readonly (LatLon & { speed?: number | null })[];
  stats: readonly [
    { label: string; value: string; unit?: string },
    { label: string; value: string; unit?: string },
    { label: string; value: string; unit?: string },
  ];
  kicker?: string;
}

export function ShareSheet({
  visible,
  onClose,
  data,
}: {
  visible: boolean;
  onClose: () => void;
  data: ShareData;
}) {
  const { t } = useTranslation('share');
  const theme = useTheme();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState(false);
  const { width: windowWidth } = useWindowDimensions();
  const cardWidth = Math.min(300, windowWidth - theme.space(8));

  const capture = async () => {
    if (!ref.current) return;
    setBusy(true);
    try {
      const uri = await captureRef(ref, {
        format: 'png',
        width: 1080,
        height: 1350,
        result: 'tmpfile',
      });
      const res = await shareImage(uri, t('dialogTitle'));
      if (!res.ok) Alert.alert(t('errorTitle'), t('error'));
    } catch {
      Alert.alert(t('errorTitle'), t('error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={t('title')} testID="share-sheet">
      <View style={{ alignItems: 'center', gap: theme.space(4) }}>
        <View ref={ref} collapsable={false}>
          <ShareCard
            trackName={data.trackName}
            date={data.date}
            bestLapMs={data.bestLapMs}
            trace={data.trace}
            stats={data.stats}
            kicker={data.kicker}
            width={cardWidth}
            testID="share-card"
          />
        </View>
        <Button
          label={t('share')}
          icon="share"
          block
          loading={busy}
          onPress={() => void capture()}
          testID="share-image"
        />
      </View>
    </Sheet>
  );
}
