/**
 * Leaderboard of a catalogue circuit: everyone / friends × all time / this month, plus the ranking
 * of rental karts (anonymous, only numbers with 3 different drivers). Pseudonyms only.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import {
  Card,
  EmptyState,
  ListItem,
  Screen,
  SectionHeader,
  Segmented,
  Skeleton,
  Text,
  useTheme,
} from '@/design';
import { lap } from '@/features/common/format';
import {
  getCloudApi,
  toCloudError,
  type LeaderboardPeriod,
  type LeaderboardRow,
  type LeaderboardScope,
  type RentalKartRow,
} from '@/services/cloud';

export function LeaderboardScreen({ trackId }: { trackId: string }) {
  const { t } = useTranslation('cloud');
  const { space } = useTheme();
  const [scope, setScope] = useState<LeaderboardScope>('all');
  const [period, setPeriod] = useState<LeaderboardPeriod>('all');
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  const [rental, setRental] = useState<RentalKartRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const api = getCloudApi();
    if (!api) return;
    let alive = true;
    api.leaderboard
      .get({ trackId, scope, period })
      .then((r) => alive && (setRows(r), setError(null)))
      .catch((e: unknown) => alive && setError(t(`errors.${toCloudError(e).code}`)));
    return () => {
      alive = false;
    };
  }, [trackId, scope, period, t]);

  useEffect(() => {
    const api = getCloudApi();
    if (!api) return;
    let alive = true;
    api.leaderboard
      .rentalKarts(trackId, period)
      .then((r) => alive && setRental(r))
      .catch(() => alive && setRental([]));
    return () => {
      alive = false;
    };
  }, [trackId, period]);

  return (
    <Screen scroll testID="leaderboard-screen">
      <View style={{ gap: space(3) }}>
        <Segmented
          options={[
            { value: 'all', label: t('leaderboard.scope.all') },
            { value: 'friends', label: t('leaderboard.scope.friends') },
          ]}
          value={scope}
          onChange={(v) => {
            setRows(null);
            setScope(v);
          }}
          testID="leaderboard-scope"
        />
        <Segmented
          options={[
            { value: 'all', label: t('leaderboard.period.all') },
            { value: 'month', label: t('leaderboard.period.month') },
          ]}
          value={period}
          onChange={(v) => {
            setRows(null);
            setRental(null);
            setPeriod(v);
          }}
          testID="leaderboard-period"
        />
        {error ? (
          <Text color="danger" testID="leaderboard-error">
            {error}
          </Text>
        ) : rows === null ? (
          <Skeleton height={120} />
        ) : rows.length === 0 ? (
          <EmptyState
            title={t('leaderboard.title')}
            message={scope === 'friends' ? t('leaderboard.emptyFriends') : t('leaderboard.empty')}
          />
        ) : (
          <Card>
            {rows.map((r) => (
              <ListItem
                key={`${r.rank}-${r.username}-${r.drivenAt}`}
                title={`${r.rank}. ${r.username}${r.isMe ? ` (${t('leaderboard.me')})` : ''}`}
                subtitle={r.kartType ?? undefined}
                value={lap(r.timeMs)}
                icon={r.isMe ? 'check' : r.isFriend ? 'chrono' : undefined}
                iconColor={r.isMe ? 'accent' : 'textDim'}
                testID={`leaderboard-row-${r.rank}`}
              />
            ))}
          </Card>
        )}

        <SectionHeader title={t('leaderboard.rentalTitle')} />
        {rental === null ? (
          <Skeleton height={80} />
        ) : rental.length === 0 ? (
          <Text color="textDim" testID="rental-empty">
            {t('leaderboard.rentalEmpty')}
          </Text>
        ) : (
          <Card>
            {rental.map((k, i) => (
              <ListItem
                key={k.rentalNumber}
                title={`${i + 1}. #${k.rentalNumber}`}
                subtitle={`${t('leaderboard.drivers', { count: k.drivers })} · ${t('leaderboard.best')} ${lap(k.bestTimeMs)}`}
                value={lap(k.medianBestMs)}
                testID={`rental-row-${k.rentalNumber}`}
              />
            ))}
            <Text variant="caption" color="textDim">
              {t('leaderboard.median')}
            </Text>
          </Card>
        )}
      </View>
    </Screen>
  );
}
