/**
 * Design tokens. `tint` is the brand accent — swap it once the name/brand is set.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#16161D',
    background: '#FAF5EC',
    surface: '#FFFDF8',
    backgroundElement: '#F2EBDF',
    backgroundSelected: '#E8DFD0',
    textSecondary: '#6E6A64',
    textTertiary: '#A19B92',
    border: '#EAE1D2',
    tint: '#E4572E',
    tintSoft: '#FCE9E3',
    onTint: '#FFFFFF',
    featured: '#FFF7E6',
    featuredBorder: '#EBC66B',
    alertNormal: '#EAF1FF',
    alertHigh: '#FFE8E5',
    danger: '#C62828',
    success: '#1E8E5A',
    overlay: 'rgba(0,0,0,0.35)',
    shadow: '#000000',
  },
  dark: {
    text: '#F5F5F7',
    background: '#0B0B0E',
    surface: '#17171C',
    backgroundElement: '#1F1F25',
    backgroundSelected: '#2C2C33',
    textSecondary: '#A6A6B0',
    textTertiary: '#6E6E78',
    border: '#26262D',
    tint: '#FF7550',
    tintSoft: '#3A1D14',
    onTint: '#1A0A04',
    featured: '#221C10',
    featuredBorder: '#7A6223',
    alertNormal: '#14223A',
    alertHigh: '#3A1814',
    danger: '#FF6B6B',
    success: '#3DD68C',
    overlay: 'rgba(0,0,0,0.5)',
    shadow: '#000000',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Gradient + SF Symbol used as artwork when an event has no image. */
export const CategoryArt: Record<string, { colors: [string, string]; icon: string }> = {
  entertainment: { colors: ['#7B2FF7', '#F107A3'], icon: 'music.note' },
  festivals: { colors: ['#FF8A00', '#E52E71'], icon: 'sparkles' },
  'arts-culture': { colors: ['#1D976C', '#93F9B9'], icon: 'paintpalette.fill' },
  family: { colors: ['#36D1DC', '#5B86E5'], icon: 'figure.2.and.child.holdinghands' },
  'sports-rec': { colors: ['#11998E', '#38EF7D'], icon: 'figure.run' },
  library: { colors: ['#8E54E9', '#4776E6'], icon: 'books.vertical.fill' },
  seniors: { colors: ['#F7971E', '#FFD200'], icon: 'person.2.fill' },
  community: { colors: ['#E4572E', '#F3A712'], icon: 'person.3.fill' },
  'food-help': { colors: ['#56AB2F', '#A8E063'], icon: 'basket.fill' },
  elections: { colors: ['#1E3C72', '#2A5298'], icon: 'checkmark.seal.fill' },
  'city-services': { colors: ['#485563', '#29323C'], icon: 'building.2.fill' },
  government: { colors: ['#304352', '#6B8299'], icon: 'building.columns.fill' },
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

/** Launch/splash background — matches the light theme's cream. */
export const SplashBackground = '#FAF5EC';

export const Radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

/** Soft card shadow (iOS); Android uses elevation. */
export const CardShadow = Platform.select({
  ios: { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  android: { elevation: 3 },
  default: {},
});

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
