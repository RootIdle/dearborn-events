import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { SymbolView } from 'expo-symbols';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlertBanner } from '@/components/alert-banner';
import { EventRail, SectionHeader } from '@/components/event-rail';
import { FactOfDay, FeedCard, NextPlan, PickOfDay, StoriesRow, dayNumber, isNewEvent, type PickLabel } from '@/components/feed';
import { FeaturedCard } from '@/components/featured-card';
import { TrendingChart } from '@/components/trending-chart';
import { ThemedText } from '@/components/themed-text';
import { FestiveEffect, pickFestivePreview } from '@/components/festive-effect';
import { WeatherChip } from '@/components/weather-chip';
import { App } from '@/constants/app';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { getActiveAlerts, getEvents, getForYou, getPick, getPromotions, getSavedEvents, getTrending, logPromotion, type EventItem } from '@/lib/api';
import { categoryName, getLang, t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { asOfNextDate, dayKey, greeting, startOfDay, weekendRange } from '@/lib/dates';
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

/** Sold out or cancelled: still listed, but not something to pick or put up front. */
const unavailable = (e: EventItem) => e.sold_out || e.status === 'cancelled';

/**
 * With no Pick of the day chosen, a Top pick stands in (one of those within the week if any, a different one
 * each day). Both are set in the admin portal; the app never picks on its own.
 */
function standInPick(feed: EventItem[], now: Date, day: number): EventItem | null {
  const tops = feed.filter((e) => e.home_tier === 'top' && !unavailable(e));
  const weekEnd = startOfDay(now, 7).getTime();
  const soon = tops.filter((e) => new Date(asOfNextDate(e).starts_at).getTime() < weekEnd);
  const pool = soon.length ? soon : tops;
  return pool.length ? pool[day % pool.length] : null;
}

/** How far ahead the two fresh picks reach, so ticketed shows a month or more out get seen while tickets last. */
const FRESH_DAYS = 75;

/** Needs a ticket: there's somewhere to buy one and it isn't free. */
const ticketed = (e: EventItem) => !!e.ticket_url && e.is_free !== true;

/**
 * The two cards that open the feed ("Fresh picks, every day"): a different pair each day, drawn from everything
 * worth seeing in the next FRESH_DAYS days. The first is a ticketed event when there is one (so people find
 * them early); the second is picked for this person when we know their taste (`personal`, from For you),
 * otherwise from all the rest. Flyers first: events with a photo when there are enough.
 */
function freshPicks(pool: EventItem[], day: number, skip: (e: EventItem) => boolean, personal: EventItem[] = []): EventItem[] {
  const ok = pool.filter((e) => !unavailable(e) && !skip(e));
  const withArt = ok.filter((e) => e.image_url);
  const usable = withArt.length >= 4 ? withArt : ok;
  const tickets = usable.filter(ticketed);
  const first = tickets.length ? tickets[day % tickets.length] : usable.length ? usable[day % usable.length] : undefined;
  if (!first) return [];
  // Half the list ahead of where the first slot is, moving one a day, so every event gets its turn.
  const rest = usable.filter((e) => seriesKey(e) !== seriesKey(first));
  // Their top few matches take turns, so it's personal and still changes daily.
  const mine = personal.filter((e) => !unavailable(e) && !skip(e) && e.image_url && seriesKey(e) !== seriesKey(first)).slice(0, 5);
  if (mine.length) return [first, mine[day % mine.length]];
  const second = rest.length ? rest[(day + Math.floor(rest.length / 2)) % rest.length] : undefined;
  return second ? [first, second] : [first];
}

/** "Tonight's pick", "This weekend's pick"…: Pick of the day (chosen in the admin portal, never automatically). */
function pickLabelFor(pick: EventItem | null, now: Date): { pick?: EventItem; label: PickLabel } {
  if (!pick) return { label: 'pickOfDay' };
  const starts = new Date(asOfNextDate(pick).starts_at);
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
  // Pick of the day is the centerpiece: its card grows or shrinks so all of it shows on the first screen.
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [viewport, setViewport] = useState(0);
  const [pickTop, setPickTop] = useState(0);
  const pickCard = pickCardHeight(viewport, pickTop, insets.bottom, width);

  const { data, error, loading, refreshing, refresh } = useAsync(async () => {
    const now = new Date();
    // Pick of the day loads alongside the rest.
    const pickRequest = getPick().catch(() => null);
    const [soon, reminders, trending, freshPool, forYou, saved, promos, alerts, holidays] = await Promise.all([
      // Stories: real events this month (at least the next week). Closures and trash pickup live in the City tab.
      getEvents({ from: now, to: startOfDay(now, Math.max(7, daysLeftInMonth(now))), kinds: ['event'], limit: 150 }),
      // Pinned first: seasons, clock changes, election day, early voting, school closures (next 30 days).
      getEvents({ from: now, to: startOfDay(now, 30), important: true, limit: 6 }).catch(() => []),
      getTrending({ from: now, to: startOfDay(now, 45) }, 40),
      // The pool the two fresh picks rotate through: further ahead, so a show a month out still gets its day.
      getTrending({ from: now, to: startOfDay(now, FRESH_DAYS) }, 80).catch(() => []),
      // Learns from hearts, saves and Going (guests too, from the hearts on this phone).
      getForYou({ from: now, to: startOfDay(now, 45) }, 12).catch(() => []),
      user ? getSavedEvents().catch(() => []) : Promise.resolve([]),
      getPromotions().catch(() => ({ featured: [], boosted: [] })),
      getActiveAlerts().catch(() => []),
      // Holidays (U.S. holidays and days on the city calendar); their closure notices stay in the City tab.
      getEvents({ from: now, to: startOfDay(now, 60), kinds: ['observance'], limit: 8 }).catch(() => []),
    ]);
    const chosen = await pickRequest;
    const day = dayNumber(now);
    // Boosted events (paid; Featured includes Boost) go first: in Happening soon after the reminders, and in
    // the feed right after the top card.
    const boosted = promos.boosted.map((p) => p.event).filter((e) => !unavailable(e));
    const boostedIds = new Set(boosted.map((e) => e.id));
    const { pick, label: pickLabel } = pickLabelFor(chosen ?? standInPick(trending, now, day), now);
    // Two fresh picks open the feed (paid boosts right after the first, as sold), then the most popular.
    const fresh = freshPicks(freshPool.length ? freshPool : trending, day, (e) => boostedIds.has(e.id) || (!!pick && seriesKey(e) === seriesKey(pick)), forYou);
    const freshSeries = new Set(fresh.map(seriesKey));
    const popular = trending.filter((e) => !boostedIds.has(e.id) && !freshSeries.has(seriesKey(e)));
    const feed = [...fresh.slice(0, 1), ...boosted, ...fresh.slice(1), ...popular];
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
      // Not repeating the cards above it.
      forYou: forYou.filter((e) => !freshSeries.has(seriesKey(e)) && (!pick || seriesKey(e) !== seriesKey(pick))),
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
    3: data?.forYou.length ? <EventRail title={t('discover.forYou')} subtitle={forYouSubtitle(data.forYou)} events={data.forYou} /> : null,
    4: data?.holidays.length ? <EventRail title={t('discover.holidays')} subtitle={t('discover.holidaysSub')} events={data.holidays} /> : null,
    5: <FactOfDay event={data?.fact} />,
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView
        onLayout={(e) => setViewport(e.nativeEvent.layout.height)}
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
            <Image source={require('@/assets/images/logo-mark.png')} style={styles.logo} contentFit="contain" accessibilityLabel={App.name} />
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

        <View onLayout={(e) => setPickTop(e.nativeEvent.layout.y)}>
          <PickOfDay event={data?.pick} label={data?.pickLabel} cardHeight={pickCard} />
        </View>

        <NextPlan event={data?.nextPlan} />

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

        <Pressable onPress={() => WebBrowser.openBrowserAsync(getLang() === 'ar' ? App.promoteUrl.replace('/promote/', '/ar/promote/') : App.promoteUrl)} style={[styles.advertise, { borderColor: theme.border }]}>
          <SymbolView name="sparkles" tintColor={theme.textSecondary} size={18} />
          <ThemedText style={styles.advertiseText} themeColor="textSecondary">
            {t('discover.promote')}
          </ThemedText>
          <SymbolView name="chevron.forward" tintColor={theme.textTertiary} size={12} />
        </Pressable>
      </ScrollView>
      {/* The season, for a few seconds when the app opens. */}
      <FestiveEffect />
    </SafeAreaView>
  );
}

/** Room for the tab bar under the scroll view (iOS draws it over the bottom of the screen), plus a small gap. */
const TAB_BAR = 52;
const PICK_INTRO = 28; // the intro line above the card, and the gap under it

/**
 * The Pick of the day card's height: whatever is left of the first screen under everything above it, so the
 * whole card shows without scrolling. Kept between a sensible minimum and a portrait shape no taller than
 * 1.4 × its width (the info panel under the image takes part of it). Until the layout is measured, the card sizes itself by width.
 */
function pickCardHeight(viewport: number, top: number, bottomInset: number, width: number): number | undefined {
  if (!viewport || !top) return undefined;
  const room = viewport - top - bottomInset - TAB_BAR - PICK_INTRO;
  return Math.round(Math.max(380, Math.min(room, (width - 40) * 1.4)));
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: Spacing.four, paddingBottom: Spacing.six },
  pad: { paddingHorizontal: Spacing.three + 4 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.three + 4, paddingTop: Spacing.two },
  // Logo and weather sit in equal side columns so the title stays truly centered.
  // The pin mark, in the same 64-wide column as the weather so the title stays centered.
  logo: { width: 64, height: 64 },
  side: { width: 64, alignItems: 'flex-end' },
  // Even side padding keeps the title centered and clear of the logo's overhang.
  // Header type follows the common app scale: a 24pt title (two short lines), not the 34pt iOS large title,
  // which is meant for a single line and made this header dominate the screen.
  greeting: { flex: 1, fontSize: 24, lineHeight: 29, fontWeight: 700, letterSpacing: -0.4, textAlign: 'center', paddingHorizontal: 10 },
  greetingBox: { flex: 1, alignItems: 'center', paddingHorizontal: 10 },
  greetingLine: { fontSize: 17, lineHeight: 22, fontWeight: 600, textAlign: 'center' },
  greetingName: { fontSize: 24, lineHeight: 29, fontWeight: 700, letterSpacing: -0.4, textAlign: 'center' },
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
