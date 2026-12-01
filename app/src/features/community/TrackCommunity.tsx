/**
 * Track detail: link to the leaderboards of a circuit of the public catalogue, or the button that
 * adds one of my circuits to it (`publish_track`, 5 per day). Hidden without a backend or account.
 */
import { useState } from 'react';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import type { Track } from '@chrono/timing-core';

import { Button, ListItem, SectionHeader, Text, useToast } from '@/design';
import { useServices } from '@/features/common/hooks';
import { useAuthState } from '@/services/auth';
import { getCloudApi, toCloudError } from '@/services/cloud';

export function TrackCommunity({ track, onChanged }: { track: Track; onChanged: () => void }) {
  const { t } = useTranslation('cloud');
  const s = useServices();
  const toast = useToast();
  const auth = useAuthState();
  const [busy, setBusy] = useState(false);
  if (!getCloudApi() || auth.status !== 'signedIn' || track.source === 'builtin') return null;

  async function publish() {
    setBusy(true);
    try {
      const r = await getCloudApi()!.tracks.publish(track.id);
      // the link lives in my own circuit, which then syncs like any edit (last modified wins)
      await s.repos.tracks.upsert({
        ...track,
        publicTrackId: r.publicTrackId,
        updatedAt: Date.now(),
      });
      toast.show({
        message: r.status === 'created' ? t('leaderboard.published') : t('leaderboard.duplicate'),
        tone: 'success',
      });
      onChanged();
    } catch (e) {
      toast.show({ message: t(`errors.${toCloudError(e).code}`), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SectionHeader title={t('leaderboard.title')} />
      {track.publicTrackId ? (
        <ListItem
          title={t('leaderboard.title')}
          subtitle={t('leaderboard.rental')}
          icon="chrono"
          chevron
          onPress={() =>
            router.push({
              pathname: '/leaderboard/[trackId]',
              params: { trackId: track.publicTrackId! },
            })
          }
          testID="track-leaderboard"
        />
      ) : (
        <>
          <Text color="textDim">{t('leaderboard.publishHint')}</Text>
          <Button
            label={t('leaderboard.publish')}
            variant="secondary"
            block
            loading={busy}
            onPress={() => void publish()}
            testID="track-publish"
          />
        </>
      )}
    </>
  );
}
