import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlertBanner } from '@/components/alert-banner';
import { EventRail, SectionHeader } from '@/components/event-rail';
import { EventCardCompact } from '@/components/event-card';
import { NextPlan, PickOfDay, StoriesRow, dayNumber, type PickLabel } from '@/components/feed';
import { FeaturedCard } from '@/components/featured-card';
import { TrendingChart } from '@/components/trending-chart';
import { ThemedText } from '@/components/themed-text';
import { FestiveEffect } from '@/components/festive-effect';
import { WeatherChip } from '@/components/weather-chip';
import { App } from '@/constants/app';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { getActiveAlerts, getEvents, getForYou, getPick, getPromotions, getSavedEvents, getTrending, logPromotion, type EventItem } from '@/lib/api';
import { categoryName, getLang, t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { asOfNextDate, dayKey, greeting, isHappeningNow, startOfDay, weekendRange } from '@/lib/dates';
import { useSaved } from '@/lib/saved';
import { seasonList, type SeasonKey } from '@/lib/season';

// Routine meetings and notices would bury everything else; they stay in Explore and category pages.
const NOT_FOR_FUN = ['government', 'city-services', 'elections', 'food-help'];

/** "Festival of Trees", "Festival of Trees Opens" and "Festival of Trees Preview Party" are one series in the feed. */
const seriesKey = (e: EventItem) => e.title.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).slice(0, 3).join(' ');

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
  const { username, user } = useAuth();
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
    const pickRequest = getPick().catch(() => null);
    const [upcoming, trending, freshPool, forYou, saved, promos, alerts] = await Promise.all([
      // The next two months of events: Happening now and the season list come out of this.
      getEvents({ from: now, to: startOfDay(now, 60), kinds: ['event'], limit: 400 }),
      getTrending({ from: now, to: startOfDay(now, 45) }, 40),
      // The pool Coming up's first two rotate through: further ahead, so a show a month out still gets its day.
      getTrending({ from: now, to: startOfDay(now, FRESH_DAYS) }, 80).catch(() => []),
      // Learns from hearts, saves and Going.
      getForYou({ from: now, to: startOfDay(now, 45) }, 12).catch(() => []),
      user ? getSavedEvents().catch(() => []) : Promise.resolve([]),
      getPromotions().catch(() => ({ featured: [], boosted: [] })),
      getActiveAlerts().catch(() => []),
    ]);
    const chosen = await pickRequest;
    const day = dayNumber(now);
    const boosted = promos.boosted.map((p) => p.event).filter((e) => !unavailable(e));
    const { pick, label: pickLabel } = pickLabelFor(chosen ?? standInPick(trending, now, day), now);
    // Things to do: not sold out, not city business, not kept off the home screen in the portal.
    const fun = (e: EventItem) => !unavailable(e) && !NOT_FOR_FUN.includes(e.category?.slug ?? '') && e.home_tier !== 'low';

    // Every event shows once on this screen: whatever a section above takes, the ones below skip.
    const used = new Set<string>();
    const take = (list: EventItem[], max: number) => {
      const out: EventItem[] = [];
      for (const e of list) {
        if (out.length >= max || used.has(seriesKey(e))) continue;
        used.add(seriesKey(e));
        out.push(e);
      }
      return out;
    };
    if (pick) used.add(seriesKey(pick));
    const featured = promos.featured.length ? promos.featured[Math.floor(Math.random() * promos.featured.length)] : null;
    if (featured) used.add(seriesKey(featured.event));

    // Happening now: on right now or starting within 12 hours, what's on first. Only events with a photo.
    const dayAhead = now.getTime() + 12 * 3_600_000;
    const soonest = (e: EventItem) => new Date(asOfNextDate(e).starts_at).getTime();
    const happening = take(
      [...boosted, ...upcoming]
        .filter((e) => e.image_url && fun(e) && soonest(e) < dayAhead)
        .sort((a, b) => Number(isHappeningNow(b)) - Number(isHappeningNow(a)) || soonest(a) - soonest(b)),
      20,
    );
    // This time of year ("Christmas in Dearborn"), from what's left.
    const seasonal = seasonList(upcoming.filter((e) => fun(e) && !used.has(seriesKey(e))), now);
    const season = seasonal ? { key: seasonal.key, events: take(seasonal.events, 12) } : null;
    const picked = take(forYou.filter(fun), 10);
    // Coming up: paid boosts and a fresh pair each day lead, then what Dearborn is saving. A short list, not a feed.
    const fresh = freshPicks(freshPool.length ? freshPool : trending, day, (e) => used.has(seriesKey(e)), forYou);
    const comingUp = take([...fresh.slice(0, 1), ...boosted, ...fresh.slice(1), ...trending].filter(fun), 6);
    return {
      happening,
      pick,
      pickLabel,
      featured,
      season,
      forYou: picked,
      comingUp,
      nextPlan: saved.find((e) => new Date(e.ends_at ?? e.starts_at).getTime() > now.getTime()),
      boostedPromotions: promos.boosted.map((p) => p.promotionId),
      alerts,
    };
  }, [user?.id ?? null, version]);

  // Boosted events lead Happening soon, at the top of the screen: each load counts as a view for their report.
  useEffect(() => {
    for (const id of data?.boostedPromotions ?? []) logPromotion(id, 'impression');
  }, [data?.boostedPromotions]);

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
          <Image source={require('@/assets/images/logo-mark.png')} style={styles.logo} tintColor={theme.logo} contentFit="contain" accessibilityLabel={App.name} />
          {/* “Good evening,” on one line and the name under it, each shrinking to fit its line rather than wrapping. */}
          {username ? (
            <View style={styles.greetingBox}>
              <ThemedText style={styles.greetingLine} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {t('discover.greetingLine', { greeting: greeting() })}
              </ThemedText>
              <ThemedText style={styles.greetingName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                {`@${username}`}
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

        <StoriesRow events={data?.happening} />

        {data?.alerts[0] ? (
          <View style={styles.pad}>
            <AlertBanner alerts={data.alerts} />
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

        {data?.featured ? (
          <View style={styles.pad}>
            <FeaturedCard promoted={data.featured} />
          </View>
        ) : null}

        <TrendingChart refreshKey={tick} />

        {data?.season ? (
          <EventRail
            title={t(`seasons.${data.season.key as SeasonKey}.title`)}
            subtitle={t(`seasons.${data.season.key as SeasonKey}.sub`)}
            events={data.season.events}
          />
        ) : null}

        {data?.forYou.length ? <EventRail title={t('discover.forYou')} subtitle={forYouSubtitle(data.forYou)} events={data.forYou} /> : null}

        {data?.comingUp.length ? (
          <View style={{ gap: Spacing.three }}>
            <View style={styles.pad}>
              <SectionHeader title={t('discover.comingUp')} subtitle={t('discover.comingUpSub')} href={{ pathname: '/explore', params: { range: 'month' } }} />
            </View>
            <View style={[styles.list, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {data.comingUp.map((e, i) => (
                <View key={e.id}>
                  {i ? <View style={[styles.separator, { backgroundColor: theme.border }]} /> : null}
                  <EventCardCompact event={e} />
                </View>
              ))}
            </View>
          </View>
        ) : null}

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
  // Room between sections, so each one reads as its own thing.
  content: { gap: Spacing.five + 4, paddingBottom: Spacing.six },
  list: { marginHorizontal: Spacing.three + 4, borderWidth: 1, borderRadius: Radius.xl, overflow: 'hidden' },
  separator: { height: StyleSheet.hairlineWidth, marginHorizontal: Spacing.three },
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
