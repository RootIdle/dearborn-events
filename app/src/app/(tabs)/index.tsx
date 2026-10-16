import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AlertBanner } from '@/components/alert-banner';
import { CategoryTiles } from '@/components/category-tiles';
import { EventCardCompact } from '@/components/event-card';
import { EventRail, SectionHeader } from '@/components/event-rail';
import { FeaturedCard } from '@/components/featured-card';
import { ThemedText } from '@/components/themed-text';
import { App } from '@/constants/app';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { getActiveAlerts, getCategories, getEvents, getFeatured } from '@/lib/api';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { greeting, startOfDay, weekendRange } from '@/lib/dates';

// Routine meetings and service notices would bury everything else; they stay in Explore and category pages.
const HIDDEN_ON_DISCOVER = ['government', 'city-services'];

export default function DiscoverScreen() {
  const theme = useTheme();
  const { firstName } = useAuth();

  const { data, error, loading, refreshing, refresh } = useAsync(async () => {
    const now = new Date();
    const categories = await getCategories();
    const hidden = categories.filter((c) => HIDDEN_ON_DISCOVER.includes(c.slug)).map((c) => c.id);
    const base = { excludeCategoryIds: hidden };
    const [today, weekend, popular, local, upcoming, featured, alerts] = await Promise.all([
      getEvents({ ...base, from: now, to: startOfDay(now, 1), limit: 12 }),
      getEvents({ ...base, ...weekendRange(now), limit: 12 }),
      getEvents({ ...base, from: now, to: startOfDay(now, 30), orderBy: 'popular', limit: 10 }),
      getEvents({ from: now, to: startOfDay(now, 60), sourceSlug: 'instagram', limit: 12 }),
      getEvents({ ...base, from: startOfDay(now, 1), to: startOfDay(now, 21), limit: 8 }),
      getFeatured().catch(() => null),
      getActiveAlerts().catch(() => []),
    ]);
    return { categories, today, weekend, popular, local, upcoming, featured, alerts };
  }, []);

  const anyInterest = data?.popular.some((e) => e.interested + e.going > 0);

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        {/* Header */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <View style={styles.location}>
              <SymbolView name="location.fill" tintColor={theme.tint} size={12} />
              <ThemedText style={styles.locationText} themeColor="textSecondary">
                {t('discover.city')}
              </ThemedText>
            </View>
            <ThemedText style={styles.greeting}>
              {firstName ? t('discover.greeting', { greeting: greeting(), name: firstName }) : t('discover.title')}
            </ThemedText>
          </View>
          <Pressable onPress={() => router.push('/alerts')} style={[styles.iconBtn, { backgroundColor: theme.surface }, CardShadow]} hitSlop={6}>
              <SymbolView name="bell" tintColor={theme.text} size={20} />
              {data?.alerts.length ? <View style={[styles.dot, { backgroundColor: theme.tint }]} /> : null}
            </Pressable>
        </View>

        {/* Search pill */}
        <Pressable
          onPress={() => router.navigate({ pathname: '/explore', params: { focus: '1' } })}
          style={[styles.search, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <SymbolView name="magnifyingglass" tintColor={theme.textSecondary} size={17} />
          <ThemedText style={styles.searchText} themeColor="textTertiary">
            {t('discover.searchPlaceholder')}
          </ThemedText>
        </Pressable>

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

        <EventRail title={t('discover.weekend')} subtitle={t('discover.weekendSub')} events={data?.weekend} href={{ pathname: '/explore', params: { range: 'weekend' } }} />

        <EventRail
          title={t('discover.local')}
          subtitle={t('discover.localSub')}
          events={data?.local}
        />

        <EventRail
          title={anyInterest ? t('discover.popular') : t('discover.dontMiss')}
          subtitle={anyInterest ? t('discover.popularSub') : t('discover.dontMissSub')}
          events={data?.popular}
        />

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
  header: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: Spacing.three + 4, paddingTop: Spacing.two },
  location: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 },
  locationText: { fontSize: 12, fontWeight: 700, letterSpacing: 1 },
  greeting: { fontSize: 32, lineHeight: 37, fontWeight: 800, letterSpacing: -0.8 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  dot: { position: 'absolute', top: 10, end: 11, width: 9, height: 9, borderRadius: 5, borderWidth: 1.5, borderColor: '#fff' },
  search: {
    marginHorizontal: Spacing.three + 4,
    marginTop: -Spacing.two,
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
