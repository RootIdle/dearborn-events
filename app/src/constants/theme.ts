/**
 * Design tokens for Explore Dearborn.
 */

import '@/global.css';

import { Platform } from 'react-native';

/**
 * Brand tokens from brand/tokens/tokens.json (teal leads, amber sparingly, ink text),
 * on a warm cream page instead of the kit's white — the one deliberate deviation.
 */
export const Brand = {
  teal: '#0e4a5c',
  tealLight: '#2f8aa3',
  amber: '#f2a93b',
  ink: '#12232b',
  inkMuted: '#4f6670',
  surfaceTint: '#e8f1f3',
  onBrand: '#ffffff',
  /** Likes: the heart, filled and popping. */
  like: '#E0245E',
} as const;

export const Colors = {
  light: {
    text: Brand.ink,
    background: '#F0E7D6',
    surface: '#FFFDF8',
    backgroundElement: '#E8DECB',
    backgroundSelected: '#DED2BC',
    textSecondary: Brand.inkMuted,
    textTertiary: '#71858D',
    border: '#E3D8C5',
    tint: Brand.teal,
    /** The logo: teal on cream, white on dark (the brand kit's reversed version). */
    logo: Brand.teal,
    tintSoft: Brand.surfaceTint,
    onTint: Brand.onBrand,
    accent: Brand.amber,
    onAccent: Brand.ink,
    featured: '#FDF1DC',
    featuredBorder: Brand.amber,
    alertNormal: Brand.surfaceTint,
    alertHigh: '#FBE4E1',
    danger: '#B3261E',
    success: '#1F7A55',
    overlay: 'rgba(18,35,43,0.35)',
    shadow: Brand.ink,
  },
  dark: {
    text: '#eef4f6',
    background: '#0b1a20',
    surface: '#11242c',
    backgroundElement: '#16303a',
    backgroundSelected: '#1f3e4a',
    textSecondary: '#a7bcc3',
    textTertiary: '#6f868e',
    border: '#1f3741',
    tint: '#5FB3C9',
    logo: '#ffffff',
    tintSoft: '#16303a',
    onTint: '#0b1a20',
    accent: Brand.amber,
    onAccent: Brand.ink,
    featured: '#2a2414',
    featuredBorder: Brand.amber,
    alertNormal: '#16303a',
    alertHigh: '#3a1a17',
    danger: '#ff8a80',
    success: '#5fd3a1',
    overlay: 'rgba(0,0,0,0.5)',
    shadow: '#000000',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Gradient + SF Symbol used as artwork when an event has no image. */
/** Gradient + SF Symbol used as artwork when an event has no image. A calm palette led by brand teal. */
export const CategoryArt: Record<string, { colors: [string, string]; icon: string }> = {
  entertainment: { colors: ['#0e4a5c', '#2f8aa3'], icon: 'music.note' },
  festivals: { colors: ['#c7782a', '#f2a93b'], icon: 'sparkles' },
  'arts-culture': { colors: ['#5b4b8a', '#8c7bc0'], icon: 'paintpalette.fill' },
  family: { colors: ['#2f7f7a', '#5fb3a8'], icon: 'figure.2.and.child.holdinghands' },
  'sports-rec': { colors: ['#3e6b48', '#6fa07a'], icon: 'figure.run' },
  library: { colors: ['#3d5a80', '#6c8ebf'], icon: 'books.vertical.fill' },
  seniors: { colors: ['#8a5a44', '#c08a6b'], icon: 'person.2.fill' },
  community: { colors: ['#14586b', '#4f8c9c'], icon: 'person.3.fill' },
  'food-help': { colors: ['#6b7f3a', '#9bb061'], icon: 'basket.fill' },
  elections: { colors: ['#1f3a5f', '#3f6a9a'], icon: 'checkmark.seal.fill' },
  'city-services': { colors: ['#4f6670', '#7e949c'], icon: 'building.2.fill' },
  government: { colors: ['#33475b', '#5d7287'], icon: 'building.columns.fill' },
};
export const DefaultArt = CategoryArt.community;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Launch/splash background: matches the light theme's cream. */
export const SplashBackground = '#F0E7D6';

/** Brand radii: 8 chips/badges, 16 cards/buttons, full pills (md/xl kept for existing layouts). */
export const Radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 } as const;

/** Soft card shadow (iOS); Android uses elevation. */
export const CardShadow = Platform.select({
  ios: { shadowColor: Brand.ink, shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  android: { elevation: 3 },
  default: {},
});

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
