import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import { useEffect } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand, CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { featuredHeadline, logPlacementEvent, type Featured } from '@/lib/api';

/** Paid placement. Premium look, but always clearly labeled as sponsored. */
export function FeaturedCard({ featured }: { featured: Featured }) {
  const theme = useTheme();

  useEffect(() => {
    logPlacementEvent(featured.placement_id, 'impression');
  }, [featured.placement_id]);

  const open = (kind: 'website' | 'call' | 'directions', url: string) => {
    logPlacementEvent(featured.placement_id, kind);
    Linking.openURL(url).catch(() => {});
  };

  return (
    <View style={[styles.card, CardShadow, { backgroundColor: theme.surface }]}>
      <Pressable
        onPress={() => (featured.cta_url ? open('website', featured.cta_url) : logPlacementEvent(featured.placement_id, 'tap'))}>
        <View style={styles.hero}>
          {featured.image_url ? (
            <Image source={featured.image_url} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <LinearGradient colors={[Brand.teal, Brand.tealLight]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          )}
          <LinearGradient colors={['transparent', 'rgba(18,35,43,0.6)']} style={StyleSheet.absoluteFill} />
          <View style={styles.sponsored}>
            <SymbolView name="star.fill" tintColor={Brand.ink} size={11} />
            <ThemedText style={styles.sponsoredText}>
              {featured.slot === 'day' ? t('featured.today') : t('featured.week')} · {t('featured.sponsored')}
            </ThemedText>
          </View>
          <View style={styles.heroText}>
            {featured.logo_url ? <Image source={featured.logo_url} style={styles.logo} contentFit="cover" /> : null}
            <View style={{ flex: 1 }}>
              <ThemedText style={styles.name}>{featured.name}</ThemedText>
              {featuredHeadline(featured) ? (
                <ThemedText style={styles.headline} numberOfLines={2}>
                  {featuredHeadline(featured)}
                </ThemedText>
              ) : null}
            </View>
          </View>
        </View>
      </Pressable>

      <View style={styles.actions}>
        {featured.cta_url ? (
          <Action label={featured.cta_label ?? t('featured.visit')} icon="arrow.up.right" primary onPress={() => open('website', featured.cta_url!)} />
        ) : null}
        {featured.phone ? <Action label={t('featured.call')} icon="phone.fill" onPress={() => open('call', `tel:${featured.phone}`)} /> : null}
        {featured.address ? (
          <Action
            label={t('featured.directions')}
            icon="location.fill"
            onPress={() => open('directions', `https://maps.apple.com/?q=${encodeURIComponent(featured.address!)}`)}
          />
        ) : null}
      </View>
    </View>
  );
}

function Action({
  label,
  icon,
  onPress,
  primary,
}: {
  label: string;
  icon: 'arrow.up.right' | 'phone.fill' | 'location.fill';
  onPress: () => void;
  primary?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        { backgroundColor: primary ? theme.tint : theme.backgroundElement, opacity: pressed ? 0.75 : 1 },
      ]}>
      <SymbolView name={icon} tintColor={primary ? theme.onTint : theme.text} size={13} />
      <ThemedText style={[styles.actionText, { color: primary ? theme.onTint : theme.text }]}>{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.xl, overflow: 'hidden' },
  hero: { height: 176, justifyContent: 'space-between', padding: Spacing.three },
  sponsored: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Brand.amber,
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  sponsoredText: { color: Brand.ink, fontSize: 10, lineHeight: 13, fontWeight: 800, letterSpacing: 0.8 },
  heroText: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.three },
  logo: { width: 52, height: 52, borderRadius: Radius.md, borderWidth: 2, borderColor: '#fff' },
  name: { color: '#fff', fontSize: 24, lineHeight: 29, fontWeight: 800, letterSpacing: -0.4 },
  headline: { color: 'rgba(255,255,255,0.88)', fontSize: 15, lineHeight: 20, fontWeight: 500 },
  actions: { flexDirection: 'row', gap: Spacing.two, padding: Spacing.three },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: Radius.pill,
  },
  actionText: { fontSize: 14, fontWeight: 700 },
});
