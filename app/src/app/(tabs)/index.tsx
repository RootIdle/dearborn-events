import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { SymbolView } from 'expo-symbols';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AlertBanner } from '@/components/alert-banner';
import { EventRail, SectionHeader } from '@/components/event-rail';
import { FactOfDay, FeedCard, NextPlan, PickOfDay, StoriesRow, dayNumber, isNewEvent, type PickLabel } from '@/components/feed';
import { FeaturedCard } from '@/components/featured-card';
import { TrendingChart } from '@/components/trending-chart';
import { ThemedText } from '@/components/themed-text';
import { FestiveEffect, pickFestivePreview } from '@/components/festive-effect';
import { WeatherChip } from '@/components/weather-chip';
import { App } from '@/constants/app';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { getActiveAlerts, getEvents, getForYou, getPromotions, getSavedEvents, getTrending, logPromotion, type EventItem } from '@/lib/api';
import { categoryName, getLang, t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { dayKey, greeting, startOfDay, weekendRange } from '@/lib/dates';
import { useSaved } from '@/lib/saved';
import { seasonFirst } from '@/lib/season';

// Routine meetings and notices would bury everything else; they stay in Explore and category pages.
const NOT_FOR_FUN = ['government', 'city-services', 'elections', 'food-help'];

/** "Festival of Trees", "Festival of Trees Opens" and "Festival of Trees Preview Party" are one series in the feed. */
const seriesKey = (e: EventItem) => e.title.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).slice(0, 3).join(' ');

/** Days left in this Dearborn month, counting today. */
function daysLeftInMonth(now: Date): number {
  const [m, d, y] = dayKey(now).split('/').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate() - d + 1;
}

const DETROIT_HOUR = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Detroit', hour: 'numeric', hourCycle: 'h23' });

/** Pick of the day: a photo-worthy event in the next few days, a different one each day. */
/** Sold out or cancelled: still listed, but not something to pick or put up front. */
const unavailable = (e: EventItem) => e.sold_out || e.status === 'cancelled';

function choosePick(feed: EventItem[], now: Date, day: number): { pick?: EventItem; label: PickLabel } {
  const soonEnd = startOfDay(now, 3).getTime();
  // Time-bound events beat month-long runs, which are on any day.
  const isRun = (e: EventItem) => !!e.ends_at && new Date(e.ends_at).getTime() - new Date(e.starts_at).getTime() > 2 * 86_400_000;
  const soon = feed.filter((e) => e.image_url && !unavailable(e) && !isRun(e) && new Date(e.starts_at).getTime() < soonEnd);
  const pool = soon.length ? soon.slice(0, 5) : feed.filter((e) => e.image_url && !unavailable(e)).slice(0, 5);
  const list = pool.length ? pool : feed.filter((e) => !unavailable(e)).slice(0, 5);
  const pick = list.length ? list[day % list.length] : undefined;
  if (!pick) return { label: 'pickOfDay' };
  const starts = new Date(pick.starts_at);
  if (dayKey(starts) === dayKey(now) && !pick.all_day) return { pick, label: Number(DETROIT_HOUR.format(starts)) >= 17 ? 'pickTonight' : 'pickToday' };
  const weekend = weekendRange(now);
  if (starts >= weekend.from && starts < weekend.to) return { pick, label: 'pickWeekend' };
  return { pick, label: 'pickOfDay' };
}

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
  const { version } = useSaved();
  // Bumped on pull-to-refresh so sections with their own data reload too.
  const [tick, setTick] = useState(0);

  const { data, error, loading, refreshing, refresh } = useAsync(async () => {
    const now = new Date();
    const [soon, reminders, trending, forYou, saved, promos, alerts, holidays] = await Promise.all([
      // Stories: real events this month (at least the next week). Closures and trash pickup live in the City tab.
      getEvents({ from: now, to: startOfDay(now, Math.max(7, daysLeftInMonth(now))), kinds: ['event'], limit: 150 }),
      // Pinned first: seasons, clock changes, election day, early voting, school closures (next 30 days).
      getEvents({ from: now, to: startOfDay(now, 30), important: true, limit: 6 }).catch(() => []),
      getTrending({ from: now, to: startOfDay(now, 45) }, 40),
      user ? getForYou({ from: now, to: startOfDay(now, 45) }).catch(() => []) : Promise.resolve([]),
      user ? getSavedEvents().catch(() => []) : Promise.resolve([]),
      getPromotions().catch(() => ({ featured: [], boosted: [] })),
      getActiveAlerts().catch(() => []),
      // Holidays (U.S. holidays and days on the city calendar); their closure notices stay in the City tab.
      getEvents({ from: now, to: startOfDay(now, 60), kinds: ['observance'], limit: 8 }).catch(() => []),
    ]);
    const day = dayNumber(now);
    // Boosted events (paid; Featured includes Boost) go first: in Happening soon after the reminders, and in
    // the feed right after the top card.
    const boosted = promos.boosted.map((p) => p.event).filter((e) => !unavailable(e));
    const boostedIds = new Set(boosted.map((e) => e.id));
    const feed = [...trending.slice(0, 1).filter((e) => !boostedIds.has(e.id)), ...boosted, ...trending.slice(1).filter((e) => !boostedIds.has(e.id))];
    const { pick, label: pickLabel } = choosePick(trending, now, day);
    // One bubble per series ("Holiday Nights" runs 18 nights), earliest first.
    // Sold-out shows aren't a plan anyone can make.
    const stories = soon.filter((e, i) => !unavailable(e) && !NOT_FOR_FUN.includes(e.category?.slug ?? '') && soon.findIndex((x) => seriesKey(x) === seriesKey(e)) === i);
    const withFacts = feed.filter((e) => e.fun_fact);
    return {
      // Reminders, then paid boosts, then this month's big seasonal events (Halloween in October…), then the rest.
      stories: [...reminders, ...boosted, ...seasonFirst(stories.filter((e) => !boostedIds.has(e.id)), seriesKey, soon, now).slice(0, 20)],
      pick,
      pickLabel,
      // One card per series, so the feed doesn't repeat itself.
      feed: feed.filter((e, i) => (!pick || seriesKey(e) !== seriesKey(pick)) && feed.findIndex((x) => seriesKey(x) === seriesKey(e)) === i),
      fresh: new Set(feed.filter((e) => isNewEvent(e, now.getTime())).map((e) => e.id)),
      fact: withFacts.length ? withFacts[(day * 7) % withFacts.length] : undefined,
      nextPlan: saved.find((e) => new Date(e.ends_at ?? e.starts_at).getTime() > now.getTime()),
      forYou,
      // Up to three events share the Featured card; each app open shows one of them, so they get equal turns.
      featured: promos.featured.length ? promos.featured[Math.floor(Math.random() * promos.featured.length)] : null,
      boostedPromotions: promos.boosted.map((p) => p.promotionId),
      alerts,
      holidays,
    };
  }, [user?.id ?? null, version]);

  // Boosted events lead Happening soon, at the top of the screen: each load counts as a view for their report.
  useEffect(() => {
    for (const id of data?.boostedPromotions ?? []) logPromotion(id, 'impression');
  }, [data?.boostedPromotions]);

  // Extras woven into the feed after the Nth card, so it reads like a feed instead of a directory.
  const inserts: Record<number, ReactNode> = {
    1: data?.featured ? (
      <View style={styles.pad}>
        <FeaturedCard promoted={data.featured} />
      </View>
    ) : null,
    2: <TrendingChart refreshKey={tick} />,
    3: data?.holidays.length ? <EventRail title={t('discover.holidays')} subtitle={t('discover.holidaysSub')} events={data.holidays} /> : null,
    4: <FactOfDay event={data?.fact} />,
    6: data?.forYou.length ? <EventRail title={t('discover.forYou')} subtitle={forYouSubtitle(data.forYou)} events={data.forYou} /> : null,
  };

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
        {/* Header: logo · title · live weather */}
        <View style={styles.header}>
          {/* Long-press the logo: the hidden season preview switcher. */}
          <Pressable onLongPress={pickFestivePreview} delayLongPress={600} accessible={false}>
            <Image source={require('@/assets/images/logo-stacked.png')} style={styles.logo} contentFit="contain" accessibilityLabel={App.name} />
          </Pressable>
          {/* “Good evening,” on one line and the name under it, each shrinking to fit its line rather than wrapping. */}
          {firstName ? (
            <View style={styles.greetingBox}>
              <ThemedText style={styles.greetingLine} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {t('discover.greetingLine', { greeting: greeting() })}
              </ThemedText>
              <ThemedText style={styles.greetingName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                {firstName}
              </ThemedText>
            </View>
          ) : (
            <ThemedText style={styles.greeting} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
              {t('discover.title')}
            </ThemedText>
          )}
          <View style={styles.side}>
            <WeatherChip refreshKey={tick} />
          </View>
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

        <StoriesRow events={data?.stories} />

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

        <NextPlan event={data?.nextPlan} />

        <PickOfDay event={data?.pick} label={data?.pickLabel} />

        {data?.feed.length ? (
          <View style={styles.pad}>
            <SectionHeader title={t('discover.feed')} subtitle={t('discover.feedSub')} href={{ pathname: '/explore', params: { range: 'month' } }} />
          </View>
        ) : null}

        {data?.feed.map((e, i) => (
          <Fragment key={e.id}>
            <FeedCard event={e} fresh={data.fresh.has(e.id)} />
            {inserts[i + 1] ?? null}
          </Fragment>
        ))}

        <Pressable onPress={() => WebBrowser.openBrowserAsync(getLang() === 'ar' ? App.submitUrl.replace('/submit/', '/ar/submit/') : App.submitUrl)} style={[styles.advertise, { borderColor: theme.border }]}>
          <SymbolView name="plus.bubble" tintColor={theme.textSecondary} size={18} />
          <ThemedText style={styles.advertiseText} themeColor="textSecondary">
            {t('discover.submit')}
          </ThemedText>
          <SymbolView name="chevron.forward" tintColor={theme.textTertiary} size={12} />
        </Pressable>

        <Pressable onPress={() => Linking.openURL(App.sponsorUrl)} style={[styles.advertise, { borderColor: theme.border }]}>
          <SymbolView name="storefront" tintColor={theme.textSecondary} size={18} />
          <ThemedText style={styles.advertiseText} themeColor="textSecondary">
            {t('discover.advertise')}
          </ThemedText>
          <SymbolView name="chevron.forward" tintColor={theme.textTertiary} size={12} />
        </Pressable>
      </ScrollView>
      {/* The season, for a few seconds when the app opens. */}
      <FestiveEffect />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: Spacing.four, paddingBottom: Spacing.six },
  pad: { paddingHorizontal: Spacing.three + 4 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.three + 4, paddingTop: Spacing.two },
  // Logo and weather sit in equal side columns so the title stays truly centered.
  // Drawn larger than its 64×72 slot (negative margins keep the slot), so nothing else moves. The image's
  // own transparent border keeps the visible logo inside the header's top padding and off the search bar.
  logo: { width: 84, height: 94, marginTop: -15, marginBottom: -7, marginEnd: -20 },
  side: { width: 64, alignItems: 'flex-end' },
  // Even side padding keeps the title centered and clear of the logo's overhang.
  greeting: { flex: 1, fontSize: 34, lineHeight: 40, fontWeight: 800, letterSpacing: -0.8, textAlign: 'center', paddingHorizontal: 10 },
  greetingBox: { flex: 1, alignItems: 'center', paddingHorizontal: 10 },
  greetingLine: { fontSize: 26, lineHeight: 32, fontWeight: 800, letterSpacing: -0.6, textAlign: 'center' },
  greetingName: { fontSize: 30, lineHeight: 36, fontWeight: 800, letterSpacing: -0.7, textAlign: 'center' },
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
