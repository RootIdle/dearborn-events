import { I18nManager, StyleSheet, Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';

import { fontFamilyFor } from '@/constants/fonts';
import { useI18n } from '@/i18n';
import { useTheme, type Palette } from '@/lib/theme';

type ColorKey = { [K in keyof Palette]: Palette[K] extends string ? K : never }[keyof Palette];

export type TextVariant =
  | 'display'
  | 'title'
  | 'headline'
  | 'section'
  | 'body'
  | 'bodyStrong'
  | 'small'
  | 'smallStrong'
  | 'caption'
  | 'eyebrow'
  | 'button';

export type TextProps = RNTextProps & {
  variant?: TextVariant;
  /** A palette color name (text, soft, muted, accentText, onAccent ...). Defaults to text. */
  color?: ColorKey;
};

/** Space Grotesk for display sizes; Inter for the rest; IBM Plex Sans Arabic for everything in Arabic. */
const DISPLAY = new Set<TextVariant>(['display', 'title', 'headline', 'section']);

const styles = StyleSheet.create({
  display: { fontSize: 36, lineHeight: 38, fontWeight: 700, letterSpacing: -0.7 },
  title: { fontSize: 28, lineHeight: 31, fontWeight: 700, letterSpacing: -0.5 },
  headline: { fontSize: 22, lineHeight: 24, fontWeight: 700, letterSpacing: -0.2 },
  section: { fontSize: 20, lineHeight: 24, fontWeight: 700 },
  body: { fontSize: 16, lineHeight: 24, fontWeight: 400 },
  bodyStrong: { fontSize: 16, lineHeight: 22, fontWeight: 600 },
  small: { fontSize: 14, lineHeight: 20, fontWeight: 400 },
  smallStrong: { fontSize: 14, lineHeight: 20, fontWeight: 600 },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: 500 },
  eyebrow: { fontSize: 11, lineHeight: 14, fontWeight: 700, letterSpacing: 1.1 },
  button: { fontSize: 16, lineHeight: 20, fontWeight: 600 },
});

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** The text of a node when it is plain strings (and numbers), for choosing its direction. */
function plain(children: unknown): string | null {
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children)) {
    const parts = children.map(plain);
    return parts.every((p) => p !== null) ? parts.join('') : null;
  }
  return null;
}

export function Text({ style, variant = 'body', color = 'text', ...rest }: TextProps) {
  const palette = useTheme();
  const { isRTL } = useI18n();
  const flat: { -readonly [K in keyof TextStyle]: TextStyle[K] } = { ...StyleSheet.flatten([{ color: palette[color] }, styles[variant], style]) };

  if (!flat.fontFamily) {
    flat.fontFamily = fontFamilyFor(flat.fontWeight, isRTL, DISPLAY.has(variant));
    delete flat.fontWeight;
  }
  if (isRTL) {
    // Arabic letters join; tracking breaks the joins. Arabic also needs more line height (x1.1 per the spec).
    flat.letterSpacing = 0;
    if (flat.lineHeight) flat.lineHeight = Math.round(flat.lineHeight * 1.15);
    const str = plain(rest.children);
    flat.writingDirection = str !== null && !ARABIC.test(str) && /[A-Za-z]/.test(str) ? 'ltr' : 'rtl';
    // With native RTL the system aligns text; in Expo Go (JS-only RTL) align it ourselves.
    if (!flat.textAlign && !I18nManager.isRTL) flat.textAlign = 'right';
  }
  // Dynamic Type up to 200% (spec); tight tiles cap themselves with their own maxFontSizeMultiplier.
  return <RNText maxFontSizeMultiplier={2} style={flat} {...rest} />;
}

/** The pre-v2 name and props, for components not yet moved to `Text`. */
export function ThemedText({ type = 'default', themeColor, ...rest }: RNTextProps & { type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code'; themeColor?: ColorKey }) {
  const variant: TextVariant = ({ default: 'body', title: 'display', small: 'small', smallBold: 'smallStrong', subtitle: 'title', link: 'small', linkPrimary: 'smallStrong', code: 'caption' } as const)[type];
  return <Text variant={variant} color={type === 'linkPrimary' ? 'accentText' : (themeColor ?? 'text')} {...rest} />;
}
