/**
 * Step 6 — track. Location granted → `detectTrack` on the current position. Otherwise (or "not
 * this one"): search the local library, create a track, or "I'll drive one lap to create it".
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import type { Track } from '@chrono/timing-core';

import { Button, Card, EmptyState, ListItem, Skeleton, Text, TextField, useTheme } from '@/design';
import { useFocusData, useServices } from '@/features/common/hooks';

import { filterTracks, locateNearbyTrack, type NearbyResult } from '../trackDetect';

export function TrackStep({
  selectedId,
  onDone,
}: {
  selectedId: string | null | undefined;
  onDone: (trackId: string | null) => void;
}) {
  const { t } = useTranslation('onboarding');
  const theme = useTheme();
  const s = useServices();
  const tracks = useFocusData(() => s.repos.tracks.list());
  const [nearby, setNearby] = useState<NearbyResult | null>(null);
  const [browse, setBrowse] = useState(false);
  const [query, setQuery] = useState('');
  const list = tracks.data;

  useEffect(() => {
    if (!list || nearby) return;
    let alive = true;
    void locateNearbyTrack(list)
      .catch((): NearbyResult => ({ status: 'noFix' }))
      .then((r) => alive && setNearby(r));
    return () => {
      alive = false;
    };
  }, [list, nearby]);

  const loading = !list || !nearby;
  const detected = nearby?.status === 'found' ? nearby.track : null;

  const header = (
    <View style={{ gap: theme.space(1) }}>
      <Text variant="title" accessibilityRole="header">
        {t('track.title')}
      </Text>
      <Text color="textDim">{t('track.body')}</Text>
    </View>
  );

  const createActions = (
    <View style={{ gap: theme.space(2) }}>
      <Button
        label={t('track.create')}
        icon="plus"
        variant="secondary"
        block
        onPress={() => router.push('/track/edit')}
        testID="onboarding-track-create"
      />
      <Button
        label={t('track.learn')}
        icon="flag"
        variant="ghost"
        block
        onPress={() => onDone(null)}
        testID="onboarding-track-learn"
      />
    </View>
  );

  if (loading) {
    return (
      <View style={{ gap: theme.space(4) }} testID="onboarding-track">
        {header}
        <Text color="textDim" accessibilityLiveRegion="polite">
          {t('track.locating')}
        </Text>
        <Skeleton height={72} />
        <Skeleton height={48} />
      </View>
    );
  }

  if (detected && !browse) {
    return (
      <View style={{ gap: theme.space(4) }} testID="onboarding-track">
        {header}
        <Card testID="onboarding-track-detected">
          <Text variant="label" color="textDim">
            {t('track.detected')}
          </Text>
          <Text variant="headline">{detected.name}</Text>
        </Card>
        <Button
          label={t('track.confirm')}
          block
          size="lg"
          onPress={() => onDone(detected.id)}
          testID="onboarding-track-confirm"
        />
        <Button
          label={t('track.other')}
          variant="ghost"
          block
          onPress={() => setBrowse(true)}
          testID="onboarding-track-other"
        />
      </View>
    );
  }

  const why =
    nearby?.status === 'noPermission'
      ? t('track.noPermission')
      : nearby?.status === 'noFix'
        ? t('track.noFix')
        : nearby?.status === 'none'
          ? t('track.noneNearby')
          : null;
  const shown = filterTracks(list, query);

  return (
    <View style={{ gap: theme.space(4) }} testID="onboarding-track">
      {header}
      {why ? (
        <Text color="textDim" testID="onboarding-track-why">
          {why}
        </Text>
      ) : null}
      {list.length === 0 ? (
        <View testID="onboarding-track-empty">
          <EmptyState icon="map" title={t('track.emptyTitle')} message={t('track.emptyBody')} />
        </View>
      ) : (
        <>
          <TextField
            label={t('track.search')}
            value={query}
            onChangeText={setQuery}
            placeholder={t('track.searchPlaceholder')}
            testID="onboarding-track-search"
          />
          <Card padding={0}>
            {shown.length === 0 ? (
              <View style={{ padding: theme.space(4) }}>
                <Text color="textDim">{t('track.noMatch')}</Text>
              </View>
            ) : (
              shown.map((tr: Track) => (
                <ListItem
                  key={tr.id}
                  title={tr.name}
                  subtitle={tr.city ?? undefined}
                  icon={tr.id === selectedId ? 'check' : 'flag'}
                  iconColor={tr.id === selectedId ? 'accent' : 'textDim'}
                  onPress={() => onDone(tr.id)}
                  testID={`onboarding-track-item-${tr.id}`}
                />
              ))
            )}
          </Card>
        </>
      )}
      {createActions}
    </View>
  );
}
