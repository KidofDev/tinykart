/**
 * Kart form extension: "rental kart" switch, the number painted on it and the karting centre (a
 * circuit of the public catalogue, picked among MY circuits that were added to it). Shown only when
 * the build has a backend: offline the kart form is unchanged.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Track } from '@chrono/timing-core';

import { Chip, Text, TextField, Toggle, useTheme } from '@/design';
import { useServices } from '@/features/common/hooks';
import { getCloudApi } from '@/services/cloud';

export interface RentalValue {
  rental: boolean;
  number: string;
  centerTrackId: string | null;
}

/** at most 8 characters, letters and digits (as painted on the kart) */
export const cleanRentalNumber = (v: string) => v.replace(/[^A-Za-z0-9]/g, '').slice(0, 8);

export function RentalKartFields({
  value,
  onChange,
}: {
  value: RentalValue;
  onChange: (v: RentalValue) => void;
}) {
  const { t } = useTranslation('cloud');
  const { space } = useTheme();
  const s = useServices();
  const [tracks, setTracks] = useState<Track[]>([]);
  const enabled = getCloudApi() != null;

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    s.repos.tracks
      .list()
      .then((l) => alive && setTracks(l.filter((x) => x.publicTrackId)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled, s]);

  if (!enabled) return null;
  return (
    <View style={{ gap: space(3) }}>
      <Toggle
        label={t('rentalKart.kind')}
        value={value.rental}
        onValueChange={(rental) => onChange({ ...value, rental })}
        testID="karts-rental"
      />
      {value.rental ? (
        <>
          <TextField
            label={t('rentalKart.number')}
            hint={t('rentalKart.numberHint')}
            value={value.number}
            onChangeText={(v) => onChange({ ...value, number: cleanRentalNumber(v) })}
            autoCapitalize="characters"
            maxLength={8}
            testID="karts-rental-number"
          />
          <Text variant="bodyStrong">{t('rentalKart.centre')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            <Chip
              label={t('rentalKart.centreNone')}
              selected={value.centerTrackId == null}
              onPress={() => onChange({ ...value, centerTrackId: null })}
              testID="karts-centre-none"
            />
            {tracks.map((tr) => (
              <Chip
                key={tr.id}
                label={tr.name}
                selected={value.centerTrackId === tr.publicTrackId}
                onPress={() => onChange({ ...value, centerTrackId: tr.publicTrackId ?? null })}
                testID={`karts-centre-${tr.id}`}
              />
            ))}
          </View>
          <Text variant="caption" color="textDim">
            {t('rentalKart.centreHint')}
          </Text>
        </>
      ) : null}
    </View>
  );
}
