/**
 * Step 3 — pilot profile: first name, level, kart type + free category, speed unit.
 * Written to `settings.profile` (with `updatedAt`) and `settings.units`. Editable later.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Chip, Segmented, Text, TextField, useTheme } from '@/design';
import { useSettings } from '@/features/common/hooks';
import type { KartType, PilotLevel } from '@/services/contracts';
import type { SpeedUnit } from '@/stores/settings';

export const LEVELS: readonly PilotLevel[] = ['beginner', 'regular', 'advanced', 'competition'];
export const KART_TYPES: readonly KartType[] = ['rental', 'twoStroke', 'fourStroke', 'electric'];

export function ProfileStep({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation('onboarding');
  const theme = useTheme();
  const [settings, update] = useSettings();
  const p = settings.profile;
  const [firstName, setFirstName] = useState(p.firstName);
  const [level, setLevel] = useState<PilotLevel | null>(p.level);
  const [kartType, setKartType] = useState<KartType | null>(p.kartType);
  const [category, setCategory] = useState(p.category);
  const [units, setUnits] = useState<SpeedUnit>(settings.units);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await update({
        units,
        profile: {
          firstName: firstName.trim(),
          level,
          kartType,
          category: category.trim(),
          updatedAt: Date.now(),
        },
      });
    } finally {
      setBusy(false);
    }
    onDone();
  };

  return (
    <View style={{ gap: theme.space(5) }} testID="onboarding-profile">
      <View style={{ gap: theme.space(1) }}>
        <Text variant="title" accessibilityRole="header">
          {t('profile.title')}
        </Text>
        <Text color="textDim">{t('profile.body')}</Text>
      </View>
      <TextField
        label={t('profile.firstName')}
        value={firstName}
        onChangeText={setFirstName}
        placeholder={t('profile.firstNamePlaceholder')}
        autoCapitalize="words"
        autoComplete="given-name"
        maxLength={40}
        testID="onboarding-profile-name"
      />
      <View style={{ gap: theme.space(2) }}>
        <Text variant="label" color="textDim">
          {t('profile.level')}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space(2) }}>
          {LEVELS.map((l) => (
            <Chip
              key={l}
              label={t(`profile.levels.${l}`)}
              selected={level === l}
              onPress={() => setLevel(level === l ? null : l)}
              testID={`onboarding-level-${l}`}
            />
          ))}
        </View>
      </View>
      <View style={{ gap: theme.space(2) }}>
        <Text variant="label" color="textDim">
          {t('profile.kartType')}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space(2) }}>
          {KART_TYPES.map((k) => (
            <Chip
              key={k}
              label={t(`profile.kartTypes.${k}`)}
              selected={kartType === k}
              onPress={() => setKartType(kartType === k ? null : k)}
              testID={`onboarding-kart-${k}`}
            />
          ))}
        </View>
      </View>
      <TextField
        label={t('profile.category')}
        value={category}
        onChangeText={setCategory}
        placeholder={t('profile.categoryPlaceholder')}
        hint={t('profile.categoryHint')}
        maxLength={40}
        testID="onboarding-profile-category"
      />
      <View style={{ gap: theme.space(2) }}>
        <Text variant="label" color="textDim">
          {t('profile.units')}
        </Text>
        <Segmented<SpeedUnit>
          value={units}
          onChange={setUnits}
          accessibilityLabel={t('profile.units')}
          options={[
            { value: 'kmh', label: 'km/h' },
            { value: 'mph', label: 'mph' },
          ]}
          testID="onboarding-units"
        />
      </View>
      <Text variant="caption" color="textDim">
        {t('profile.later')}
      </Text>
      <Button
        label={t('next')}
        block
        size="lg"
        loading={busy}
        onPress={() => void save()}
        testID="onboarding-profile-next"
      />
    </View>
  );
}
