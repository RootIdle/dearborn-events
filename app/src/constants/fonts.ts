/**
 * Brand type: Outfit for Latin text (Regular 400 / Medium 500 / SemiBold 600, per the brand kit),
 * IBM Plex Sans Arabic for Arabic, since Outfit has no Arabic letters.
 * Only these three weights are bundled.
 */
import { IBMPlexSansArabic_400Regular } from '@expo-google-fonts/ibm-plex-sans-arabic/400Regular';
import { IBMPlexSansArabic_500Medium } from '@expo-google-fonts/ibm-plex-sans-arabic/500Medium';
import { IBMPlexSansArabic_600SemiBold } from '@expo-google-fonts/ibm-plex-sans-arabic/600SemiBold';
import { Outfit_400Regular } from '@expo-google-fonts/outfit/400Regular';
import { Outfit_500Medium } from '@expo-google-fonts/outfit/500Medium';
import { Outfit_600SemiBold } from '@expo-google-fonts/outfit/600SemiBold';
import type { TextStyle } from 'react-native';

export const BrandFonts = {
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_600SemiBold,
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
};

/**
 * Custom fonts on iOS/Android pick a weight by family name, not `fontWeight`.
 * Anything 600 and up is SemiBold — the brand's heaviest weight.
 */
export function fontFamilyFor(weight: TextStyle['fontWeight'], arabic: boolean): string {
  const w = Number(weight === 'bold' ? 700 : weight === 'normal' || weight == null ? 400 : weight);
  const suffix = w >= 600 ? '600SemiBold' : w >= 500 ? '500Medium' : '400Regular';
  return `${arabic ? 'IBMPlexSansArabic' : 'Outfit'}_${suffix}`;
}
