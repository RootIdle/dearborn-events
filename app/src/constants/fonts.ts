/**
 * Type (docs/v2-spec/docs/04-design-system.md): Inter for body and UI, Space Grotesk for headings and display
 * numbers, IBM Plex Sans Arabic for everything in Arabic.
 */
import { IBMPlexSansArabic_400Regular } from '@expo-google-fonts/ibm-plex-sans-arabic/400Regular';
import { IBMPlexSansArabic_500Medium } from '@expo-google-fonts/ibm-plex-sans-arabic/500Medium';
import { IBMPlexSansArabic_600SemiBold } from '@expo-google-fonts/ibm-plex-sans-arabic/600SemiBold';
import { IBMPlexSansArabic_700Bold } from '@expo-google-fonts/ibm-plex-sans-arabic/700Bold';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { SpaceGrotesk_500Medium } from '@expo-google-fonts/space-grotesk/500Medium';
import { SpaceGrotesk_600SemiBold } from '@expo-google-fonts/space-grotesk/600SemiBold';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold';
import type { TextStyle } from 'react-native';

export const BrandFonts = {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
};

const SUFFIX: Record<number, string> = { 400: '400Regular', 500: '500Medium', 600: '600SemiBold', 700: '700Bold' };

/**
 * Custom fonts on iOS and Android pick a weight by family name, not `fontWeight`. `display` uses Space Grotesk
 * (500 to 700) for headings and numbers; Arabic always uses IBM Plex Sans Arabic.
 */
export function fontFamilyFor(weight: TextStyle['fontWeight'], arabic: boolean, display = false): string {
  const raw = Number(weight === 'bold' ? 700 : weight === 'normal' || weight == null ? 400 : weight);
  const w = raw >= 700 ? 700 : raw >= 600 ? 600 : raw >= 500 ? 500 : 400;
  if (arabic) return `IBMPlexSansArabic_${SUFFIX[w]}`;
  if (display) return `SpaceGrotesk_${SUFFIX[Math.max(w, 500)]}`;
  return `Inter_${SUFFIX[w]}`;
}
