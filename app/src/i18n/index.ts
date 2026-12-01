/**
 * i18n setup (lead). One JSON file per namespace and language; each namespace has one owner
 * (see .team/CONTRACTS.md). Add keys to BOTH fr and en. Default language = device (fr for French devices, en otherwise).
 */
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getLocales } from 'expo-localization';

import fr_common from './locales/fr/common.json';
import fr_onboarding from './locales/fr/onboarding.json';
import fr_live from './locales/fr/live.json';
import fr_sessions from './locales/fr/sessions.json';
import fr_analysis from './locales/fr/analysis.json';
import fr_tracks from './locales/fr/tracks.json';
import fr_kartbox from './locales/fr/kartbox.json';
import fr_settings from './locales/fr/settings.json';
import fr_share from './locales/fr/share.json';
import fr_auth from './locales/fr/auth.json';
import fr_sync from './locales/fr/sync.json';
import fr_tips from './locales/fr/tips.json';
import fr_cloud from './locales/fr/cloud.json';
import en_common from './locales/en/common.json';
import en_onboarding from './locales/en/onboarding.json';
import en_live from './locales/en/live.json';
import en_sessions from './locales/en/sessions.json';
import en_analysis from './locales/en/analysis.json';
import en_tracks from './locales/en/tracks.json';
import en_kartbox from './locales/en/kartbox.json';
import en_settings from './locales/en/settings.json';
import en_share from './locales/en/share.json';
import en_auth from './locales/en/auth.json';
import en_sync from './locales/en/sync.json';
import en_tips from './locales/en/tips.json';
import en_cloud from './locales/en/cloud.json';

export const namespaces = [
  'common',
  'onboarding',
  'live',
  'sessions',
  'analysis',
  'tracks',
  'kartbox',
  'settings',
  'share',
  'auth',
  'sync',
  'tips',
  'cloud',
] as const;
export type Namespace = (typeof namespaces)[number];

export const resources = {
  fr: {
    common: fr_common,
    onboarding: fr_onboarding,
    live: fr_live,
    sessions: fr_sessions,
    analysis: fr_analysis,
    tracks: fr_tracks,
    kartbox: fr_kartbox,
    settings: fr_settings,
    share: fr_share,
    auth: fr_auth,
    sync: fr_sync,
    tips: fr_tips,
    cloud: fr_cloud,
  },
  en: {
    common: en_common,
    onboarding: en_onboarding,
    live: en_live,
    sessions: en_sessions,
    analysis: en_analysis,
    tracks: en_tracks,
    kartbox: en_kartbox,
    settings: en_settings,
    share: en_share,
    auth: en_auth,
    sync: en_sync,
    tips: en_tips,
    cloud: en_cloud,
  },
} as const;

export const supportedLanguages = ['fr', 'en'] as const;
export type Language = (typeof supportedLanguages)[number];

export function deviceLanguage(): Language {
  // French only for French-speaking devices; every other language gets English.
  const code = getLocales()[0]?.languageCode ?? 'en';
  return code === 'fr' ? 'fr' : 'en';
}

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  lng: deviceLanguage(),
  fallbackLng: 'en',
  ns: namespaces,
  defaultNS: 'common',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
