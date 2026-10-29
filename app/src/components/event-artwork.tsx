import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { CategoryArt, DefaultArt } from '@/constants/theme';
import type { EventItem } from '@/lib/api';

/** The event's photo/flyer, or category artwork (gradient + symbol) when there isn't one. */
export function EventArtwork({
  event,
  style,
  iconSize = 56,
  children,
  onAspect,
}: {
  event: Pick<EventItem, 'image_url' | 'category'>;
  style?: StyleProp<ViewStyle>;
  iconSize?: number;
  children?: ReactNode;
  /** The photo's width ÷ height once it loads, so a screen can size the frame to it. */
  onAspect?: (aspect: number) => void;
}) {
  const art = CategoryArt[event.category?.slug ?? ''] ?? DefaultArt;

  return (
    <View style={[styles.wrap, style]}>
      {event.image_url ? (
        <Image
          source={event.image_url}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={200}
          onLoad={onAspect ? (e) => e.source.width && e.source.height && onAspect(e.source.width / e.source.height) : undefined}
        />
      ) : (
        <LinearGradient colors={art.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill}>
          <View style={styles.iconWrap}>
            <SymbolView name={art.icon as SFSymbol} tintColor="rgba(255,255,255,0.9)" size={iconSize} />
          </View>
          {/* Oversized faint copy for texture */}
          <View style={styles.bgIcon} pointerEvents="none">
            <SymbolView name={art.icon as SFSymbol} tintColor="rgba(255,255,255,0.12)" size={iconSize * 3} />
          </View>
        </LinearGradient>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
  iconWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bgIcon: { position: 'absolute', end: -30, bottom: -40, transform: [{ rotate: '-12deg' }] },
});
