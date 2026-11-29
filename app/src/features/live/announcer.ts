/**
 * Voice + haptic feedback for timing events (for an earpiece under the helmet).
 * `buildAnnouncement` is pure (tested); `createFeedback` binds it to expo-speech / expo-haptics.
 */
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import type { TFunction } from 'i18next';

import type { TimingEvent } from '@chrono/timing-core';

import type { VoiceSettings } from '@/stores/settings';

import { spokenDelta, spokenLap } from '../common/format';

export function buildAnnouncement(
  e: TimingEvent,
  voice: VoiceSettings,
  t: TFunction,
  decimalSep: string,
): string | null {
  if (!voice.enabled) return null;
  const parts: string[] = [];
  if (e.type === 'lap') {
    if (voice.bestLap && e.isBest && e.deltaMs != null) parts.push(t('live:voice.bestLap'));
    if (voice.lapTime) parts.push(spokenLap(e.lap.timeMs, decimalSep));
    if (voice.delta && e.deltaMs != null) {
      const key = e.deltaMs < 0 ? 'live:voice.minus' : 'live:voice.plus';
      parts.push(t(key, { value: spokenDelta(e.deltaMs, decimalSep) }));
    }
  } else if (e.type === 'sector') {
    if (!voice.sectors || e.deltaMs == null) return null;
    const key = e.deltaMs < 0 ? 'live:voice.sectorMinus' : 'live:voice.sectorPlus';
    parts.push(t(key, { n: e.sectorIndex + 1, value: spokenDelta(e.deltaMs, decimalSep) }));
  }
  return parts.length ? parts.join('. ') : null;
}

export interface FeedbackOptions {
  voice: VoiceSettings;
  haptics: boolean;
  language: string;
  t: TFunction;
}

export function createFeedback(getOpts: () => FeedbackOptions) {
  return (e: TimingEvent) => {
    const o = getOpts();
    if (o.haptics && e.type === 'lap') {
      void (
        e.isBest
          ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)
      ).catch(() => {});
    }
    const sep = o.language === 'en' ? '.' : ',';
    const text = buildAnnouncement(e, o.voice, o.t, sep);
    if (text) {
      Speech.speak(text, {
        language: o.language === 'en' ? 'en-GB' : 'fr-FR',
        rate: o.voice.rate,
      });
    }
  };
}
