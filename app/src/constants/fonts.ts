/**
 * Type: Roboto for everything in English (body, UI, headings, numbers), IBM Plex Sans Arabic for everything in Arabic.
 * Earlier: Inter for body with Space Grotesk headings (docs/v2-spec/docs/04-design-system.md).
 */
import { IBMPlexSansArabic_400Regular } from '@expo-google-fonts/ibm-plex-sans-arabic/400Regular';
import { IBMPlexSansArabic_500Medium } from '@expo-google-fonts/ibm-plex-sans-arabic/500Medium';
import { IBMPlexSansArabic_600SemiBold } from '@expo-google-fonts/ibm-plex-sans-arabic/600SemiBold';
import { IBMPlexSansArabic_700Bold } from '@expo-google-fonts/ibm-plex-sans-arabic/700Bold';
import { Roboto_400Regular } from '@expo-google-fonts/roboto/400Regular';
import { Roboto_500Medium } from '@expo-google-fonts/roboto/500Medium';
import { Roboto_600SemiBold } from '@expo-google-fonts/roboto/600SemiBold';
import { Roboto_700Bold } from '@expo-google-fonts/roboto/700Bold';
import type { TextStyle } from 'react-native';

export const BrandFonts = {
  Roboto_400Regular,
  Roboto_500Medium,
  Roboto_600SemiBold,
  Roboto_700Bold,
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
};

const SUFFIX: Record<number, string> = { 400: '400Regular', 500: '500Medium', 600: '600SemiBold', 700: '700Bold' };

/**
 * Custom fonts on iOS and Android pick a weight by family name, not `fontWeight`. `display` (headings, numbers) is
 * Roboto too, at 500 or heavier; Arabic always uses IBM Plex Sans Arabic.
 */
export function fontFamilyFor(weight: TextStyle['fontWeight'], arabic: boolean, display = false): string {
  const raw = Number(weight === 'bold' ? 700 : weight === 'normal' || weight == null ? 400 : weight);
  const w = raw >= 700 ? 700 : raw >= 600 ? 600 : raw >= 500 ? 500 : 400;
  if (arabic) return `IBMPlexSansArabic_${SUFFIX[w]}`;
  return `Roboto_${SUFFIX[display ? Math.max(w, 500) : w]}`;
}
