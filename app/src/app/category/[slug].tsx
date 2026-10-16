import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { EventList } from '@/components/event-list';
import { ThemedText } from '@/components/themed-text';
import { CategoryArt, DefaultArt, Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { categoryName, t } from '@/i18n';
import { getCategories, getEvents } from '@/lib/api';
import { startOfDay } from '@/lib/dates';

export default function CategoryScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const theme = useTheme();
  const art = CategoryArt[slug] ?? DefaultArt;

  const { data, error, loading, refreshing, refresh } = useAsync(async () => {
    const category = (await getCategories()).find((c) => c.slug === slug) ?? null;
    const events = category
      ? await getEvents({ from: new Date(), to: startOfDay(new Date(), 90), categoryIds: [category.id] })
      : [];
    return { category, events };
  }, [slug]);

  const header = (
    <LinearGradient colors={art.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
      <SymbolView name={art.icon as SFSymbol} tintColor="#fff" size={36} />
      <ThemedText style={styles.heroTitle}>{categoryName(data?.category)}</ThemedText>
      <ThemedText style={styles.heroSub}>
        {data ? t('category.upcoming', { count: data.events.length }) : ' '}
      </ThemedText>
    </LinearGradient>
  );

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ title: categoryName(data?.category) }} />
      <EventList
        events={data?.events}
        loading={loading}
        refreshing={refreshing}
        onRefresh={refresh}
        error={error}
        header={header}
        empty={<EmptyState icon="calendar" title={t('category.emptyTitle')} message={t('category.emptyMsg')} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  hero: { borderRadius: Radius.xl, padding: Spacing.four, gap: Spacing.one, marginTop: Spacing.two },
  heroTitle: { color: '#fff', fontSize: 30, lineHeight: 36, fontWeight: 800, letterSpacing: -0.6, marginTop: Spacing.two },
  heroSub: { color: 'rgba(255,255,255,0.85)', fontSize: 15, fontWeight: 600 },
});
