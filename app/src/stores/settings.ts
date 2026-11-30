import { create } from 'zustand';

import type { GpsSourceKind } from '@chrono/timing-core';

import type { PilotProfile, SettingsRepo } from '@/services/contracts';

export type ThemePref = 'system' | 'dark' | 'light';
export type LanguagePref = 'system' | 'fr' | 'en';
export type SpeedUnit = 'kmh' | 'mph';

export interface VoiceSettings {
  enabled: boolean;
  lapTime: boolean;
  delta: boolean;
  bestLap: boolean;
  sectors: boolean;
  /** speech rate 0.5..2 */
  rate: number;
}

export interface AppSettings {
  onboardingDone: boolean;
  theme: ThemePref;
  language: LanguagePref;
  units: SpeedUnit;
  voice: VoiceSettings;
  haptics: boolean;
  /** laps shorter than this are ignored by the engine */
  minLapMs: number;
  /** fixes less accurate than this are ignored */
  maxHAccM: number;
  /** keep timing with the screen off (background location, explained separately) */
  backgroundTracking: boolean;
  preferredSource: Exclude<GpsSourceKind, 'replay'>;
  activeKartId: string | null;
  /** load online map tiles (OpenFreeMap); off = offline SVG trace only */
  mapTiles: boolean;
  /** live delta reference: personal record on the track, or the session best lap */
  deltaAgainst: 'record' | 'session';
  kartbox: { rateHz: 10 | 25; gnssMask: number; imu: boolean };
  /** pilot profile (onboarding step 3, editable in settings; synced when signed in) */
  profile: PilotProfile;
  /** contextual tips: false = never show any; `tipsSeen[id]` = already shown once */
  tipsEnabled: boolean;
  tipsSeen: Record<string, boolean>;
  /** last "what's new" version shown to an existing user (null = never) */
  whatsNewSeen: string | null;
}

export const SETTINGS_KEY = 'app.settings';

export const DEFAULT_SETTINGS: AppSettings = {
  onboardingDone: false,
  theme: 'system',
  language: 'system',
  units: 'kmh',
  voice: { enabled: true, lapTime: true, delta: true, bestLap: true, sectors: false, rate: 1.1 },
  haptics: true,
  minLapMs: 15000,
  maxHAccM: 25,
  backgroundTracking: false,
  preferredSource: 'kartbox',
  activeKartId: null,
  mapTiles: true,
  deltaAgainst: 'record',
  kartbox: { rateHz: 25, gnssMask: 0x0f, imu: true },
  profile: { firstName: '', level: null, kartType: null, category: '', updatedAt: 0 },
  tipsEnabled: true,
  tipsSeen: {},
  whatsNewSeen: null,
};

/** Deep-merges stored values over defaults so new settings get sane values after updates. */
export function mergeSettings(stored: Partial<AppSettings> | null | undefined): AppSettings {
  const s = stored ?? {};
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    voice: { ...DEFAULT_SETTINGS.voice, ...(s.voice ?? {}) },
    kartbox: { ...DEFAULT_SETTINGS.kartbox, ...(s.kartbox ?? {}) },
    profile: { ...DEFAULT_SETTINGS.profile, ...(s.profile ?? {}) },
    tipsSeen: { ...(s.tipsSeen ?? {}) },
  };
}

export type SettingsPatch = Partial<Omit<AppSettings, 'voice' | 'kartbox' | 'profile'>> & {
  voice?: Partial<VoiceSettings>;
  kartbox?: Partial<AppSettings['kartbox']>;
  profile?: Partial<PilotProfile>;
};

interface SettingsState {
  settings: AppSettings;
  hydrated: boolean;
  hydrate: (repo: SettingsRepo) => Promise<void>;
  update: (repo: SettingsRepo, patch: SettingsPatch) => Promise<void>;
  reset: () => void;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  hydrated: false,
  async hydrate(repo) {
    try {
      const stored = await repo.get<Partial<AppSettings> | null>(SETTINGS_KEY, null);
      set({ settings: mergeSettings(stored), hydrated: true });
    } catch {
      set({ hydrated: true });
    }
  },
  async update(repo, patch) {
    const cur = get().settings;
    const next = mergeSettings({
      ...cur,
      ...patch,
      voice: { ...cur.voice, ...(patch.voice ?? {}) },
      kartbox: { ...cur.kartbox, ...(patch.kartbox ?? {}) },
      profile: { ...cur.profile, ...(patch.profile ?? {}) },
    });
    set({ settings: next });
    await repo.set(SETTINGS_KEY, next);
  },
  reset() {
    set({ settings: DEFAULT_SETTINGS });
  },
}));
