/**
 * Track editor: finish line and sector lines placed on the map with two taps each, crossing
 * direction, name. Background = existing outline, a session trace (`sessionId`) or the
 * current position. Creating a track from a session re-times that session.
 */
import { useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import { useTranslation } from 'react-i18next';

import { distanceM, type Gate, type LatLon, type Track } from '@chrono/timing-core';

import { Button, Card, Segmented, Screen, Text, useTheme } from '@/design';
import { decimate } from '@/features/charts/paths';
import { Field } from '@/features/common/Field';
import { useData, useServices } from '@/features/common/hooks';
import { gateLine, type MapLine } from '@/features/map/geo';
import { TrackMap } from '@/features/map/TrackMap';

import { retimeSession } from './retime';

type Mode = 'start' | 'split';
type Dir = 'auto' | 'pos' | 'neg';

export function outlineLength(points: readonly LatLon[]): number {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += distanceM(points[i - 1]!, points[i]!);
  return d;
}

export function TrackEditorScreen({ id, sessionId }: { id?: string; sessionId?: string }) {
  const { t } = useTranslation('tracks');
  const theme = useTheme();
  const s = useServices();
  const [name, setName] = useState('');
  const [start, setStart] = useState<LatLon[]>([]);
  const [splits, setSplits] = useState<Gate[]>([]);
  const [pending, setPending] = useState<LatLon | null>(null);
  const [mode, setMode] = useState<Mode>('start');
  const [dir, setDir] = useState<Dir>('auto');
  const [saving, setSaving] = useState(false);
  const [here, setHere] = useState<LatLon | null>(null);

  const { data } = useData(
    async () => {
      const existing = id ? await s.repos.tracks.get(id) : null;
      const fixes = sessionId ? await s.repos.sessions.getFixes(sessionId) : [];
      return { existing, trace: decimate(fixes, 1500).map((f) => ({ lat: f.lat, lon: f.lon })) };
    },
    `${id ?? ''}|${sessionId ?? ''}`,
  );

  // populate the form from the existing track (once loaded)
  const existing = data?.existing ?? null;
  const [loadedId, setLoadedId] = useState<string | null>(null);
  if (existing && loadedId !== existing.id) {
    setLoadedId(existing.id);
    setName(existing.name);
    setStart([existing.start.a, existing.start.b]);
    setSplits(existing.splits);
    setDir(existing.direction === 1 ? 'pos' : existing.direction === -1 ? 'neg' : 'auto');
  }

  // frame the map on the current position when there is no background trace
  useEffect(() => {
    if (id || sessionId) return;
    void (async () => {
      const perm = await Location.getForegroundPermissionsAsync();
      if (!perm.granted) return;
      const pos = await Location.getLastKnownPositionAsync();
      if (pos) setHere({ lat: pos.coords.latitude, lon: pos.coords.longitude });
    })().catch(() => {});
  }, [id, sessionId]);

  const background: LatLon[] = useMemo(
    () => (data?.trace.length ? data.trace : (existing?.outline ?? [])),
    [data, existing],
  );

  const onTap = (p: LatLon) => {
    if (mode === 'start') {
      setStart((cur) => (cur.length >= 2 ? [p] : [...cur, p]));
    } else if (pending) {
      setSplits((cur) => [...cur, { a: pending, b: p }]);
      setPending(null);
    } else {
      setPending(p);
    }
  };

  const undo = () => {
    if (mode === 'split') {
      if (pending) setPending(null);
      else setSplits((cur) => cur.slice(0, -1));
    } else setStart((cur) => cur.slice(0, -1));
  };

  const lines: MapLine[] = [
    ...(background.length > 1
      ? [{ points: background, color: theme.colors.textDim, width: 3 }]
      : []),
    ...(start.length === 2 ? [gateLine({ a: start[0]!, b: start[1]! }, theme.colors.text, 5)] : []),
    ...splits.map((g, i) =>
      gateLine(g, theme.colors.sectors[(i + 1) % theme.colors.sectors.length]!, 4),
    ),
  ];
  const dots = [
    ...(start.length === 1 ? [{ p: start[0]!, color: theme.colors.text }] : []),
    ...(pending ? [{ p: pending, color: theme.colors.accent }] : []),
  ];
  const fit =
    background.length > 1
      ? background
      : here
        ? [
            { lat: here.lat - 0.003, lon: here.lon - 0.004 },
            { lat: here.lat + 0.003, lon: here.lon + 0.004 },
          ]
        : start.length
          ? start
          : undefined;

  const canSave = name.trim().length > 0 && start.length === 2;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const now = Date.now();
      const outline = existing?.outline ?? (background.length > 2 ? background : null);
      const track: Track = {
        id: existing?.id ?? s.newId(),
        name: name.trim(),
        country: existing?.country ?? null,
        city: existing?.city ?? null,
        start: { a: start[0]!, b: start[1]! },
        direction: dir === 'pos' ? 1 : dir === 'neg' ? -1 : 0,
        splits,
        outline,
        lengthM: existing?.lengthM ?? (outline ? Math.round(outlineLength(outline)) : null),
        source: existing?.source ?? 'user',
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      await s.repos.tracks.upsert(track);
      if (sessionId) await retimeSession(s.repos.sessions, sessionId, track).catch(() => null);
      router.replace(`/track/${track.id}`);
    } catch {
      Alert.alert(t('editor.errorTitle'), t('editor.error'));
    } finally {
      setSaving(false);
    }
  };

  const instruction =
    mode === 'start'
      ? start.length === 0
        ? t('editor.tapStartA')
        : start.length === 1
          ? t('editor.tapStartB')
          : t('editor.startDone')
      : pending
        ? t('editor.tapSplitB')
        : t('editor.tapSplitA', { n: splits.length + 1 });

  return (
    <Screen scroll testID="track-editor-screen">
      <Field label={t('editor.name')} value={name} onChangeText={setName} testID="editor-name" />
      <Segmented<Mode>
        value={mode}
        onChange={(m) => {
          setMode(m);
          setPending(null);
        }}
        accessibilityLabel={t('editor.mode')}
        options={[
          { value: 'start', label: t('editor.modeStart') },
          { value: 'split', label: t('editor.modeSplit') },
        ]}
        testID="editor-mode"
      />
      <Text accessibilityLiveRegion="polite" testID="editor-instruction">
        {instruction}
      </Text>
      <TrackMap
        lines={lines}
        dots={dots}
        fitPoints={fit}
        height={340}
        onPress={onTap}
        label={t('editor.mapA11y')}
        testID="editor-map"
      />
      {background.length === 0 && !here ? (
        <Text variant="caption" color="textDim">
          {t('editor.noBackground')}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: theme.space(2) }}>
        <Button
          label={t('editor.undo')}
          variant="secondary"
          icon="chevronLeft"
          onPress={undo}
          disabled={start.length === 0 && splits.length === 0 && !pending}
          testID="editor-undo"
        />
        <Button
          label={t('editor.clearSplits')}
          variant="ghost"
          onPress={() => {
            setSplits([]);
            setPending(null);
          }}
          disabled={splits.length === 0}
          testID="editor-clear-splits"
        />
      </View>
      <Card>
        <Text variant="label" color="textDim">
          {t('editor.direction')}
        </Text>
        <Segmented<Dir>
          value={dir}
          onChange={setDir}
          accessibilityLabel={t('editor.direction')}
          options={[
            { value: 'auto', label: t('editor.dirAuto') },
            { value: 'pos', label: t('editor.dirPos') },
            { value: 'neg', label: t('editor.dirNeg') },
          ]}
          testID="editor-direction"
        />
        <Text variant="caption" color="textDim">
          {t('editor.directionHint')}
        </Text>
      </Card>
      <Text variant="caption" color="textDim">
        {t('editor.summary', { count: splits.length + 1 })}
      </Text>
      <Button
        label={t('editor.save')}
        icon="check"
        block
        disabled={!canSave}
        loading={saving}
        onPress={() => void save()}
        testID="editor-save"
      />
    </Screen>
  );
}
