/**
 * Simulator: replays a trace through the LocationHub (replay mode) at ×1/×2/×4 on the demo
 * track, or a loaded `{track, fixes}` JSON. Deep link for E2E / screenshots:
 * `chronokart://simulator?autostart=1&speed=4`.
 */
import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { useTranslation } from 'react-i18next';

import type { GpsFix, Track } from '@chrono/timing-core';

import { Button, Card, Screen, Segmented, Text } from '@/design';
import { useServices } from '@/features/common/hooks';
import { readTextFile } from '@/services/export/fs';
import { setPendingReplay } from '@/stores/live';

import { buildDemoReplay, parseTraceFile, type TraceFile } from './trace';

type Speed = '1' | '2' | '4';

export function SimulatorScreen({
  autostart,
  speed,
  flashHoldMs,
}: {
  autostart?: string;
  speed?: string;
  /** reserved to store captures: holds the Live lap flash (ms) */
  flashHoldMs?: string;
}) {
  const { t } = useTranslation('live');
  const s = useServices();
  const [sp, setSp] = useState<Speed>(speed === '1' || speed === '2' ? speed : '4');
  const [file, setFile] = useState<{ name: string; data: TraceFile } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const auto = useRef(false);

  const start = async (speedValue: number) => {
    setBusy(true);
    try {
      let track: Track;
      let fixes: GpsFix[];
      if (file) {
        track = file.data.track;
        fixes = file.data.fixes.length ? file.data.fixes : buildDemoReplay(track).fixes;
      } else {
        const demo = buildDemoReplay();
        track = { ...demo.track, name: t('simulator.demo') };
        fixes = demo.fixes;
      }
      const existing = await s.repos.tracks.get(track.id);
      if (!existing) await s.repos.tracks.upsert(track);
      setPendingReplay({ fixes, speed: speedValue });
      router.push({
        pathname: '/live',
        params: flashHoldMs ? { trackId: track.id, flashHoldMs } : { trackId: track.id },
      });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (autostart === '1' && !auto.current) {
      auto.current = true;
      void start(Number(speed) || 4);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autostart]);

  const load = async () => {
    setError(null);
    const res = await DocumentPicker.getDocumentAsync({ type: 'application/json' });
    if (res.canceled || !res.assets[0]) return;
    try {
      const data = parseTraceFile(await readTextFile(res.assets[0].uri));
      setFile({ name: res.assets[0].name, data });
    } catch {
      setError(t('simulator.loadError'));
    }
  };

  return (
    <Screen
      scroll
      footer={
        <Button
          label={t('simulator.start')}
          icon="play"
          size="lg"
          block
          loading={busy}
          onPress={() => void start(Number(sp))}
          testID="simulator-start"
        />
      }
      testID="simulator-screen"
    >
      <Text color="textDim">{t('simulator.intro')}</Text>
      <Card>
        <Text variant="label" color="textDim">
          {t('simulator.trace')}
        </Text>
        <Text testID="simulator-trace-name">
          {file ? t('simulator.loaded', { name: file.name }) : t('simulator.demo')}
        </Text>
        <Button
          label={t('simulator.load')}
          variant="secondary"
          icon="import"
          onPress={() => void load()}
          testID="simulator-load"
        />
        {error ? <Text color="danger">{error}</Text> : null}
      </Card>
      <Card>
        <Text variant="bodyStrong">{t('simulator.speed')}</Text>
        <Segmented<Speed>
          value={sp}
          onChange={setSp}
          accessibilityLabel={t('simulator.speed')}
          options={[
            { value: '1', label: '×1' },
            { value: '2', label: '×2' },
            { value: '4', label: '×4' },
          ]}
          testID="simulator-speed"
        />
      </Card>
    </Screen>
  );
}
