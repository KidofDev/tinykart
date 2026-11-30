/** About: version, privacy (external link), open-source licences, developer gallery (dev builds). */
import { useState } from 'react';
import { Linking, View } from 'react-native';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';

import {
  BrandMark,
  Card,
  Gallery,
  ListItem,
  Screen,
  SectionHeader,
  Text,
  useTheme,
} from '@/design';
import { MAP_ATTRIBUTION, PRIVACY_URL, SOURCE_URL } from '@/features/common/constants';

/** Main open-source components shipped in the app (MIT unless noted). */
export const LICENCES: readonly { name: string; licence: string }[] = [
  { name: 'React Native, React', licence: 'MIT' },
  { name: 'Expo SDK, expo-router', licence: 'MIT' },
  { name: 'MapLibre React Native', licence: 'MIT' },
  { name: 'MapLibre Native', licence: 'BSD-2-Clause' },
  { name: 'React Native Skia', licence: 'MIT' },
  { name: 'Reanimated, Worklets, Gesture Handler', licence: 'MIT' },
  { name: 'react-native-ble-plx', licence: 'Apache-2.0' },
  { name: 'react-native-svg', licence: 'MIT' },
  { name: 'react-native-view-shot', licence: 'MIT' },
  { name: 'i18next, react-i18next', licence: 'MIT' },
  { name: 'zustand', licence: 'MIT' },
  { name: 'Inter, Barlow Condensed, JetBrains Mono', licence: 'SIL OFL 1.1' },
  { name: 'OpenStreetMap data (via OpenFreeMap)', licence: 'ODbL' },
];

export function AboutScreen() {
  const { t } = useTranslation('settings');
  const theme = useTheme();
  const [gallery, setGallery] = useState(false);
  const version = Constants.expoConfig?.version ?? '2.0.0';

  return (
    <Screen scroll testID="about-screen">
      <View style={{ alignItems: 'center', gap: theme.space(2) }}>
        <BrandMark size={72} tile />
        <Text variant="title">{t('common:appName')}</Text>
        <Text color="textDim" testID="about-version">
          {t('about.version', { version })}
        </Text>
      </View>
      <Card>
        <Text>{t('about.privacySummary')}</Text>
      </Card>
      <ListItem
        title={t('about.privacy')}
        icon="info"
        chevron
        onPress={() => void Linking.openURL(PRIVACY_URL)}
        testID="about-privacy"
      />
      <ListItem
        title={t('about.source')}
        icon="export"
        chevron
        onPress={() => void Linking.openURL(SOURCE_URL)}
        testID="about-source"
      />
      <SectionHeader title={t('about.licences')} />
      <Card>
        {LICENCES.map((l) => (
          <View
            key={l.name}
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              gap: theme.space(3),
            }}
          >
            <Text style={{ flexShrink: 1 }}>{l.name}</Text>
            <Text color="textDim">{l.licence}</Text>
          </View>
        ))}
        <Text variant="caption" color="textDim">
          {MAP_ATTRIBUTION}
        </Text>
      </Card>
      {__DEV__ ? (
        <>
          <ListItem
            title={t('about.gallery')}
            icon="gear"
            onPress={() => setGallery((g) => !g)}
            testID="about-gallery"
          />
          {gallery ? <Gallery /> : null}
        </>
      ) : null}
    </Screen>
  );
}
