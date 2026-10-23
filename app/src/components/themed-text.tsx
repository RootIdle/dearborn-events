import { I18nManager, Platform, StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

import { fontFamilyFor } from '@/constants/fonts';
import { Brand, Fonts, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const { isRTL } = useI18n();
  // A mutable copy: React Native 0.88 types flattened styles as read-only.
  const flat: { -readonly [K in keyof TextStyle]: TextStyle[K] } = { ...StyleSheet.flatten([{ color: theme[themeColor ?? 'text'] }, styles[type], style]) };

  // Brand fonts: Outfit (Latin) / IBM Plex Sans Arabic, chosen by weight. Code text keeps its mono font.
  if (type !== 'code' && !flat.fontFamily) {
    flat.fontFamily = fontFamilyFor(flat.fontWeight, isRTL);
    delete flat.fontWeight;
  }

  if (isRTL) {
    // Arabic letters join; tracking breaks the joins. Arabic script also needs a bit more line height.
    flat.letterSpacing = 0;
    if (flat.lineHeight) flat.lineHeight = Math.round(flat.lineHeight * 1.15);
    flat.writingDirection = 'rtl';
    // With native RTL the system aligns text naturally; in Expo Go (JS-only RTL) align it ourselves.
    if (!flat.textAlign && !I18nManager.isRTL) flat.textAlign = 'right';
  }

  // Larger iPhone text sizes still apply, up to 1.3x, so tight layouts (tiles, chips) never overflow.
  return <Text maxFontSizeMultiplier={1.3} style={flat} {...rest} />;
}

const styles = StyleSheet.create({
  small: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 500,
  },
  smallBold: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 700,
  },
  default: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: 500,
  },
  title: {
    fontSize: 48,
    fontWeight: 600,
    lineHeight: 52,
  },
  subtitle: {
    fontSize: 32,
    lineHeight: 44,
    fontWeight: 600,
  },
  link: {
    lineHeight: 30,
    fontSize: 14,
  },
  linkPrimary: {
    lineHeight: 30,
    fontSize: 14,
    color: Brand.teal,
  },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: 700 }) ?? 500,
    fontSize: 12,
  },
});
