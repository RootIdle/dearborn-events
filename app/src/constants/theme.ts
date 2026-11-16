/**
 * Layout constants for version 2 (docs/v2-spec/design/tokens.json). Colors live in lib/theme.tsx and come only
 * from tokens; this file holds sizes and the poster colors used when an event has no photo.
 */
import '@/global.css';

import { Platform } from 'react-native';

import { tokens } from '@/shared/tokens';

/** 4/8 rhythm from the tokens. */
export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
  gutter: 24,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  button: tokens.radius.button,
  lg: 16,
  card: tokens.radius.card,
  xl: 24,
  sheet: tokens.radius.sheet,
  pill: tokens.radius.chip,
} as const;

export const MinTarget = tokens.minTarget;
/** Room at the bottom of a tab's scroll for the iPhone tab bar (about 49pt) plus breathing space; add the safe-area inset. */
export const TAB_BAR_SPACE = 88;

/** Poster tiles for events without a photo: the boards' palette, chosen by category so a category reads the same everywhere. */
export const PosterColors = ['#FF8A3D', '#2EC4B6', '#B8A4FF', '#7BD389', '#FFC145', '#FF7AB6', '#8CC8FF', '#4D7CFE'] as const;

/**
 * The same palette by name, for anything that needs a fixed color (City types, roll call, avatars, shortcut icons).
 * One list, so a "yellow" is the same yellow everywhere. Always paired with ink text, never white.
 */
export const Swatch = {
  orange: '#FF8A3D',
  teal: '#2EC4B6',
  violet: '#B8A4FF',
  green: '#7BD389',
  yellow: '#FFC145',
  pink: '#FF7AB6',
  sky: '#8CC8FF',
  blue: '#4D7CFE',
  peach: '#F2B279',
  /** Icon tints on light cards (darker, so they read on white). */
  greenIcon: '#2EAD5B',
  orangeIcon: '#E0712C',
  heart: '#E0245E',
  /** Notification dot. */
  alert: '#FF5A3C',
} as const;

/**
 * The Circle's tokens (Social Circle Changes/circle/design/tokens.json): brand teal and amber, ink, surfaces.
 * Sizes follow the same file: 12pt caps labels, 13pt captions, 16pt body, 18pt subtitles, 28/34 screen title;
 * spacing 8/16/24/40; radius 8 (chips), 16 (cards, buttons), full (pills, avatars). Text stays in Roboto.
 */
export const CircleTokens = {
  light: { teal: '#0e4a5c', amber: '#f2a93b', ink: '#12232b', inkMuted: '#4f6670', surface: '#ffffff', tint: '#e8f1f3', onBrand: '#ffffff' },
  dark: { teal: '#2f8aa3', amber: '#f2a93b', ink: '#eef4f6', inkMuted: '#a7bcc3', surface: '#0b1a20', tint: '#16303a', onBrand: '#0b1a20' },
  /** Text on amber is always the light ink, in both modes. */
  onAmber: '#12232b',
  space: { s2: 8, s4: 16, s6: 24, s10: 40 },
  radius: { sm: 8, md: 16, full: 9999 },
  type: { title: { fontSize: 28, lineHeight: 34 }, subtitle: { fontSize: 18, lineHeight: 24 }, body: { fontSize: 16, lineHeight: 24 }, caption: { fontSize: 13, lineHeight: 18 }, label: { fontSize: 12, lineHeight: 16, letterSpacing: 0.5 } },
} as const;

const CATEGORY_POSTER: Record<string, string> = {
  entertainment: '#B8A4FF',
  festivals: '#FFC145',
  'arts-culture': '#2EC4B6',
  family: '#FF8A3D',
  'sports-rec': '#7BD389',
  library: '#8CC8FF',
  seniors: '#F2B279',
  community: '#FF7AB6',
  'faith-culture': '#2EC4B6',
  'food-help': '#7BD389',
  elections: '#4D7CFE',
  'city-services': '#8CC8FF',
  government: '#8CC8FF',
};

/** The artwork icon for an event without a photo, by category (as in 1.0). */
export const CATEGORY_ICON: Record<string, string> = {
  entertainment: 'music.note',
  festivals: 'sparkles',
  'arts-culture': 'paintpalette.fill',
  family: 'figure.2.and.child.holdinghands',
  'sports-rec': 'figure.run',
  library: 'books.vertical.fill',
  seniors: 'person.2.fill',
  community: 'person.3.fill',
  'faith-culture': 'moon.stars.fill',
  'food-help': 'basket.fill',
  elections: 'checkmark.seal.fill',
  'city-services': 'building.2.fill',
  government: 'building.columns.fill',
};

/** The event's own poster color, else its category's, else one picked from its id. */
export function posterColor(e: { poster_color?: string | null; category?: { slug: string } | null; id?: string }): string {
  if (e.poster_color) return e.poster_color;
  const byCat = e.category ? CATEGORY_POSTER[e.category.slug] : undefined;
  if (byCat) return byCat;
  const n = [...(e.id ?? '')].reduce((a, c) => a + c.charCodeAt(0), 0);
  return PosterColors[n % PosterColors.length];
}

/** Soft card shadow on iOS; Android uses elevation. Used sparingly: borders separate cards first. */
export const CardShadow = Platform.select({
  ios: { shadowColor: tokens.inkOnAccent, shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  android: { elevation: 2 },
  default: {},
});

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
