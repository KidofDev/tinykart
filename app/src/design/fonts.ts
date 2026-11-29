import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { BarlowCondensed_600SemiBold } from '@expo-google-fonts/barlow-condensed/600SemiBold';
import { BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed/700Bold';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono/500Medium';

import { fontFamilies } from './tokens';

/** Font files keyed by the family names used in `tokens.fontFamilies`. Per-weight imports keep
 *  the bundle to the 7 faces actually used. */
export const designFontMap = {
  [fontFamilies.text]: Inter_400Regular,
  [fontFamilies.textMedium]: Inter_500Medium,
  [fontFamilies.textSemiBold]: Inter_600SemiBold,
  [fontFamilies.textBold]: Inter_700Bold,
  [fontFamilies.numeric]: BarlowCondensed_600SemiBold,
  [fontFamilies.numericBold]: BarlowCondensed_700Bold,
  [fontFamilies.mono]: JetBrainsMono_500Medium,
};

/**
 * Loads the design fonts. Returns `[loaded, error]`. Keep the splash screen up until `loaded`
 * (or `error`: the system fonts are then used, layout stays correct because numbers are tabular).
 */
export function useDesignFonts(): [boolean, Error | null] {
  return useFonts(designFontMap);
}
