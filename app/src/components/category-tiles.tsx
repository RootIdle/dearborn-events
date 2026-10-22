import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { CategoryArt, DefaultArt, Spacing } from '@/constants/theme';
import { categoryName, getLang, hScrollStyles } from '@/i18n';
import type { Category } from '@/lib/api';

/** Round gradient tiles (Eventbrite-style) linking to each category. */
export function CategoryTiles({ categories }: { categories: Category[] }) {
  return (
    <ScrollView horizontal style={hScrollStyles().scroller} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {categories.map((c) => {
        const art = CategoryArt[c.slug] ?? DefaultArt;
        return (
          <Pressable key={c.id} onPress={() => router.push({ pathname: '/category/[slug]', params: { slug: c.slug } })} style={({ pressed }) => [styles.tile, { opacity: pressed ? 0.7 : 1 }]}>
              <LinearGradient colors={art.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.circle}>
                <SymbolView name={art.icon as SFSymbol} tintColor="#fff" size={26} />
              </LinearGradient>
              <ThemedText style={styles.label} numberOfLines={2}>
                {getLang() === 'en' ? c.name.replace(' & ', '\n& ') : categoryName(c)}
              </ThemedText>
            </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: Spacing.three + 4, gap: Spacing.three },
  // Each tile is as wide as its label needs (Airbnb/Eventbrite-style), so a long word like
  // "Entertainment" stays whole; labels only wrap between words ("Sports &" / "Recreation").
  tile: { minWidth: 72, maxWidth: 120, alignItems: 'center', gap: Spacing.two },
  circle: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 12, lineHeight: 15, fontWeight: 600, textAlign: 'center' },
});
