/** Quick setup notes form (pressures, sprockets, weather, temperatures, kart, notes). */
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Kart, SetupNotes } from '@chrono/timing-core';

import { Button, Chip, Segmented, Text, useTheme } from '@/design';
import { Field, parseDecimal } from '@/features/common/Field';

type Weather = NonNullable<SetupNotes['weather']>;

const str = (v: number | string | null | undefined) => (v == null ? '' : String(v));

export function SetupForm({
  initial,
  karts,
  onSave,
  saving,
  saveLabel,
}: {
  initial: SetupNotes;
  karts: readonly Kart[];
  onSave: (s: SetupNotes) => void;
  saving?: boolean;
  saveLabel?: string;
}) {
  const { t } = useTranslation('sessions');
  const theme = useTheme();
  const [kartId, setKartId] = useState<string | null>(initial.kartId ?? null);
  const [front, setFront] = useState(str(initial.tyrePressureFrontBar));
  const [rear, setRear] = useState(str(initial.tyrePressureRearBar));
  const [compound, setCompound] = useState(str(initial.tyreCompound));
  const [sprF, setSprF] = useState(str(initial.sprocketFront));
  const [sprR, setSprR] = useState(str(initial.sprocketRear));
  const [weather, setWeather] = useState<Weather | 'none'>(initial.weather ?? 'none');
  const [air, setAir] = useState(str(initial.airTempC));
  const [trackT, setTrackT] = useState(str(initial.trackTempC));
  const [notes, setNotes] = useState(str(initial.notes));

  const save = () =>
    onSave({
      kartId,
      tyrePressureFrontBar: parseDecimal(front),
      tyrePressureRearBar: parseDecimal(rear),
      tyreCompound: compound.trim() || null,
      sprocketFront: parseDecimal(sprF),
      sprocketRear: parseDecimal(sprR),
      weather: weather === 'none' ? null : weather,
      airTempC: parseDecimal(air),
      trackTempC: parseDecimal(trackT),
      notes: notes.trim() || null,
    });

  const row = { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space(3) } as const;

  return (
    <View style={{ gap: theme.space(4) }} testID="setup-form">
      {karts.length > 0 ? (
        <View style={{ gap: theme.space(2) }}>
          <Text variant="label" color="textDim">
            {t('setup.kart')}
          </Text>
          <ScrollView horizontal contentContainerStyle={{ gap: theme.space(2) }}>
            <Chip
              label={t('setup.noKart')}
              selected={kartId == null}
              onPress={() => setKartId(null)}
              testID="setup-kart-none"
            />
            {karts.map((k) => (
              <Chip
                key={k.id}
                label={k.name}
                icon="kart"
                selected={kartId === k.id}
                onPress={() => setKartId(k.id)}
                testID={`setup-kart-${k.id}`}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}
      <View style={row}>
        <Field
          label={t('setup.pressureFront')}
          value={front}
          onChangeText={setFront}
          keyboardType="decimal-pad"
          unit="bar"
          testID="setup-pressure-front"
        />
        <Field
          label={t('setup.pressureRear')}
          value={rear}
          onChangeText={setRear}
          keyboardType="decimal-pad"
          unit="bar"
          testID="setup-pressure-rear"
        />
      </View>
      <Field
        label={t('setup.compound')}
        value={compound}
        onChangeText={setCompound}
        testID="setup-compound"
      />
      <View style={row}>
        <Field
          label={t('setup.sprocketFront')}
          value={sprF}
          onChangeText={setSprF}
          keyboardType="number-pad"
          testID="setup-sprocket-front"
        />
        <Field
          label={t('setup.sprocketRear')}
          value={sprR}
          onChangeText={setSprR}
          keyboardType="number-pad"
          testID="setup-sprocket-rear"
        />
      </View>
      <View style={{ gap: theme.space(2) }}>
        <Text variant="label" color="textDim">
          {t('setup.weather')}
        </Text>
        <Segmented<Weather | 'none'>
          value={weather}
          onChange={setWeather}
          accessibilityLabel={t('setup.weather')}
          options={[
            { value: 'none', label: t('setup.weatherNone') },
            { value: 'dry', label: t('setup.dry') },
            { value: 'damp', label: t('setup.damp') },
            { value: 'wet', label: t('setup.wet') },
          ]}
          testID="setup-weather"
        />
      </View>
      <View style={row}>
        <Field
          label={t('setup.airTemp')}
          value={air}
          onChangeText={setAir}
          keyboardType="numeric"
          unit="°C"
          testID="setup-air-temp"
        />
        <Field
          label={t('setup.trackTemp')}
          value={trackT}
          onChangeText={setTrackT}
          keyboardType="numeric"
          unit="°C"
          testID="setup-track-temp"
        />
      </View>
      <Field
        label={t('setup.notes')}
        value={notes}
        onChangeText={setNotes}
        multiline
        testID="setup-notes"
      />
      <Button
        label={saveLabel ?? t('setup.save')}
        onPress={save}
        loading={saving}
        block
        haptic="success"
        testID="setup-save"
      />
    </View>
  );
}
