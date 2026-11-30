/** Quick setup notes form (pressures, sprockets, weather, temperatures, kart, notes). */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Kart, SetupNotes } from '@chrono/timing-core';

import { Button, Chip, NumberField, Segmented, Text, TextField, useTheme } from '@/design';

type Weather = NonNullable<SetupNotes['weather']>;

export const SETUP_RANGES = {
  pressure: { min: 0.3, max: 2, step: 0.05 },
  sprocket: { min: 1, max: 120 },
  temp: { min: -20, max: 70 },
} as const;

const clampOrNull = (v: number | null, min: number, max: number) =>
  v == null || !Number.isFinite(v) ? null : Math.min(max, Math.max(min, v));

export function SetupForm({
  initial,
  karts,
  onSave,
  saving,
  saveLabel,
  onChange,
}: {
  initial: SetupNotes;
  karts: readonly Kart[];
  /** explicit save button; omit it (and pass `onChange`) for an auto-saved form */
  onSave?: (s: SetupNotes) => void;
  saving?: boolean;
  saveLabel?: string;
  /** called after each edit with the cleaned notes (auto-save) */
  onChange?: (s: SetupNotes) => void;
}) {
  const { t } = useTranslation('sessions');
  const theme = useTheme();
  const [kartId, setKartId] = useState<string | null>(initial.kartId ?? null);
  const [front, setFront] = useState<number | null>(initial.tyrePressureFrontBar ?? null);
  const [rear, setRear] = useState<number | null>(initial.tyrePressureRearBar ?? null);
  const [compound, setCompound] = useState(initial.tyreCompound ?? '');
  const [sprF, setSprF] = useState<number | null>(initial.sprocketFront ?? null);
  const [sprR, setSprR] = useState<number | null>(initial.sprocketRear ?? null);
  const [weather, setWeather] = useState<Weather | 'none'>(initial.weather ?? 'none');
  const [air, setAir] = useState<number | null>(initial.airTempC ?? null);
  const [trackT, setTrackT] = useState<number | null>(initial.trackTempC ?? null);
  const [notes, setNotes] = useState(initial.notes ?? '');

  const { pressure, sprocket, temp } = SETUP_RANGES;
  const current = useMemo<SetupNotes>(
    () => ({
      kartId,
      tyrePressureFrontBar: clampOrNull(front, pressure.min, pressure.max),
      tyrePressureRearBar: clampOrNull(rear, pressure.min, pressure.max),
      tyreCompound: compound.trim() || null,
      sprocketFront: clampOrNull(sprF, sprocket.min, sprocket.max),
      sprocketRear: clampOrNull(sprR, sprocket.min, sprocket.max),
      weather: weather === 'none' ? null : weather,
      airTempC: clampOrNull(air, temp.min, temp.max),
      trackTempC: clampOrNull(trackT, temp.min, temp.max),
      notes: notes.trim() || null,
    }),
    [
      kartId,
      front,
      rear,
      compound,
      sprF,
      sprR,
      weather,
      air,
      trackT,
      notes,
      pressure,
      sprocket,
      temp,
    ],
  );
  const save = () => onSave?.(current);

  // auto-save: report every edit (not the initial values)
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    onChangeRef.current?.(current);
  }, [current]);

  const row = { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space(3) } as const;
  /** only fields laid out side by side grow / wrap */
  const inRow = { flexGrow: 1, flexBasis: 140 } as const;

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
        <NumberField
          label={t('setup.pressureFront')}
          value={front}
          onChangeValue={setFront}
          {...pressure}
          unit="bar"
          style={inRow}
          testID="setup-pressure-front"
        />
        <NumberField
          label={t('setup.pressureRear')}
          value={rear}
          onChangeValue={setRear}
          {...pressure}
          unit="bar"
          style={inRow}
          testID="setup-pressure-rear"
        />
      </View>
      <TextField
        label={t('setup.compound')}
        value={compound}
        onChangeText={setCompound}
        testID="setup-compound"
      />
      <View style={row}>
        <NumberField
          label={t('setup.sprocketFront')}
          value={sprF}
          onChangeValue={setSprF}
          integer
          {...sprocket}
          style={inRow}
          testID="setup-sprocket-front"
        />
        <NumberField
          label={t('setup.sprocketRear')}
          value={sprR}
          onChangeValue={setSprR}
          integer
          {...sprocket}
          style={inRow}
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
        <NumberField
          label={t('setup.airTemp')}
          value={air}
          onChangeValue={setAir}
          integer
          {...temp}
          unit="°C"
          style={inRow}
          testID="setup-air-temp"
        />
        <NumberField
          label={t('setup.trackTemp')}
          value={trackT}
          onChangeValue={setTrackT}
          integer
          {...temp}
          unit="°C"
          style={inRow}
          testID="setup-track-temp"
        />
      </View>
      <TextField
        label={t('setup.notes')}
        value={notes}
        onChangeText={setNotes}
        multiline
        testID="setup-notes"
      />
      {onSave ? (
        <Button
          label={saveLabel ?? t('setup.save')}
          onPress={save}
          loading={saving}
          block
          haptic="success"
          testID="setup-save"
        />
      ) : null}
    </View>
  );
}
