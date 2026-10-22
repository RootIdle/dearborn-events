import { Image } from 'expo-image';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AlertBanner } from '@/components/alert-banner';
import { CategoryTiles } from '@/components/category-tiles';
import { EventCardCompact } from '@/components/event-card';
import { EventRail, SectionHeader } from '@/components/event-rail';
import { FeaturedCard } from '@/components/featured-card';
import { TrendingChart } from '@/components/trending-chart';
import { ThemedText } from '@/components/themed-text';
import { App } from '@/constants/app';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { getActiveAlerts, getCategories, getEvents, getFeatured, getForYou, type EventItem } from '@/lib/api';
import { categoryName, t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { greeting, startOfDay, weekendRange } from '@/lib/dates';

// Routine meetings and service notices would bury everything else; they stay in Explore and category pages.
const HIDDEN_ON_DISCOVER = ['government', 'city-services'];

/** "Because you love Festivals & Markets." when one category dominates, otherwise a general line. */
function forYouSubtitle(events: EventItem[] | undefined): string {
  const counts = new Map<string, { n: number; category: EventItem['category'] }>();
  for (const e of events ?? []) {
    if (!e.category) continue;
    const c = counts.get(e.category.slug) ?? { n: 0, category: e.category };
    counts.set(e.category.slug, { ...c, n: c.n + 1 });
  }
  const top = [...counts.values()].sort((a, b) => b.n - a.n)[0];
  return top && top.n * 2 >= (events?.length ?? 0)
    ? t('discover.forYouSub', { category: categoryName(top.category) })
    : t('discover.forYouSubMixed');
}

export default function DiscoverScreen() {
  const theme = useTheme();
  const { firstName, user } = useAuth();
  // Bumped on pull-to-refresh so sections with their own data reload too.
  const [tick, setTick] = useState(0);

  const { data, error, loading, refreshing, refresh } = useAsync(async () => {
    const now = new Date();
    const categories = await getCategories();
    const hidden = categories.filter((c) => HIDDEN_ON_DISCOVER.includes(c.slug)).map((c) => c.id);
    const base = { excludeCategoryIds: hidden };
    const [today, weekend, forYou, local, upcoming, featured, alerts] = await Promise.all([
      getEvents({ ...base, from: now, to: startOfDay(now, 1), limit: 12 }),
      getEvents({ ...base, ...weekendRange(now), limit: 12 }),
      user ? getForYou({ from: now, to: startOfDay(now, 45) }).catch(() => []) : Promise.resolve([]),
      getEvents({ from: now, to: startOfDay(now, 60), sourceSlug: 'instagram', limit: 12 }),
      getEvents({ ...base, from: startOfDay(now, 1), to: startOfDay(now, 21), limit: 8 }),
      getFeatured().catch(() => null),
      getActiveAlerts().catch(() => []),
    ]);
    return { categories, today, weekend, forYou, local, upcoming, featured, alerts };
  }, [user?.id ?? null]);

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setTick((n) => n + 1);
              refresh();
            }}
          />
        }>
        {/* Header */}
        <View style={styles.header}>
          <ThemedText style={styles.greeting}>
            {firstName ? t('discover.greeting', { greeting: greeting(), name: firstName }) : t('discover.title')}
          </ThemedText>
          <Image source={require('@/assets/images/logo-stacked.png')} style={styles.logo} contentFit="contain" accessibilityLabel={App.name} />
        </View>

        {/* Search pill + alerts */}
        <View style={styles.searchRow}>
          <Pressable
            onPress={() => router.navigate({ pathname: '/explore', params: { focus: '1' } })}
            style={[styles.search, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <SymbolView name="magnifyingglass" tintColor={theme.textSecondary} size={17} />
            <ThemedText style={styles.searchText} themeColor="textTertiary" numberOfLines={1}>
              {t('discover.searchPlaceholder')}
            </ThemedText>
          </Pressable>
          <Pressable onPress={() => router.push('/alerts')} style={[styles.iconBtn, { backgroundColor: theme.surface }, CardShadow]} hitSlop={6}>
            <SymbolView name="bell" tintColor={theme.text} size={20} />
            {data?.alerts.length ? <View style={[styles.dot, { backgroundColor: theme.tint }]} /> : null}
          </Pressable>
        </View>

        {data ? <CategoryTiles categories={data.categories} /> : null}

        {data?.alerts[0] ? (
          <View style={styles.pad}>
            <AlertBanner alert={data.alerts[0]} moreCount={data.alerts.length - 1} />
          </View>
        ) : null}

        {loading && !data ? <ActivityIndicator style={{ marginTop: Spacing.five }} /> : null}
        {error && !data ? (
          <ThemedText style={styles.error} themeColor="textSecondary">
            {`${t('common.loadEventsError')}\n${error.message}`}
          </ThemedText>
        ) : null}

        <EventRail title={t('discover.today')} events={data?.today} href={{ pathname: '/explore', params: { range: 'today' } }} />

        {data?.featured ? (
          <View style={styles.pad}>
            <FeaturedCard featured={data.featured} />
          </View>
        ) : null}

        <TrendingChart refreshKey={tick} />

        <EventRail title={t('discover.weekend')} subtitle={t('discover.weekendSub')} events={data?.weekend} href={{ pathname: '/explore', params: { range: 'weekend' } }} />

        <EventRail
          title={t('discover.local')}
          subtitle={t('discover.localSub')}
          events={data?.local}
        />

        <EventRail title={t('discover.forYou')} subtitle={forYouSubtitle(data?.forYou)} events={data?.forYou} />

        {data?.upcoming.length ? (
          <View style={[styles.pad, { gap: Spacing.three }]}>
            <SectionHeader title={t('discover.comingUp')} subtitle={t('discover.comingUpSub')} href={{ pathname: '/explore', params: { range: 'month' } }} />
            <View style={[styles.listCard, CardShadow, { backgroundColor: theme.surface }]}>
              {data.upcoming.map((e, i) => (
                <View key={e.id}>
                  {i > 0 ? <View style={[styles.divider, { backgroundColor: theme.border }]} /> : null}
                  <EventCardCompact event={e} />
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <Pressable onPress={() => Linking.openURL(App.sponsorUrl)} style={[styles.advertise, { borderColor: theme.border }]}>
            <SymbolView name="storefront" tintColor={theme.textSecondary} size={18} />
            <ThemedText style={styles.advertiseText} themeColor="textSecondary">
              {t('discover.advertise')}
            </ThemedText>
            <SymbolView name="chevron.forward" tintColor={theme.textTertiary} size={12} />
          </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: Spacing.four + 4, paddingBottom: Spacing.six },
  pad: { paddingHorizontal: Spacing.three + 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.three + 4, paddingTop: Spacing.two },
  greeting: { flex: 1, fontSize: 32, lineHeight: 37, fontWeight: 800, letterSpacing: -0.8 },
  // Stacked lockup (800×899), sized to match the two-line title.
  logo: { width: 80, height: 90 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + 2, marginHorizontal: Spacing.three + 4, marginTop: -Spacing.two },
  iconBtn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 11, end: 13, width: 9, height: 9, borderRadius: 5, borderWidth: 1.5, borderColor: '#fff' },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 2,
    borderRadius: Radius.pill,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: 13,
  },
  searchText: { fontSize: 16, fontWeight: 500 },
  error: { textAlign: 'center', paddingHorizontal: Spacing.four },
  listCard: { borderRadius: Radius.xl, padding: Spacing.one },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: Spacing.three },
  advertise: {
    marginHorizontal: Spacing.three + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 2,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: Radius.lg,
    padding: Spacing.three,
  },
  advertiseText: { flex: 1, fontSize: 14, fontWeight: 600 },
});
