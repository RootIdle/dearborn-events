/**
 * Home. In order: header (logo, "Explore Dearborn" in two tones, Dearborn's weather), search, chips, Live right now,
 * Trending (Spotlight, a swipeable row of up to 5 big cards: paid positions labeled Sponsored, open ones filled with
 * big upcoming events; then the real Trending #1 to #5, never paid), Picks for you (photos, the chips
 * filter it), the season banner (below the first screen), Coming back next year (Date TBA).
 */
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventRow, HeroCard, LiveCard, TrendCard } from '@/components/event-card';
import { SeasonArt, bannerColors } from '@/components/season-art';
import { WeatherChip } from '@/components/weather-chip';
import { WORDMARK, Wordmark } from '@/components/wordmark';
import { FallingLeaves } from '@/components/falling-leaves';
import { Text } from '@/components/themed-text';
import { Chip, SectionHeader, Skeleton, StateMessage } from '@/components/ui';
import { Radius, Spacing, TAB_BAR_SPACE } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { hScrollStyles, t, useI18n } from '@/i18n';
import {

  getDateTba,
  getEvents,
  getLiveNow,
  isPast,
  getPicks,
  getPromotions,
  getTrendingRanked,
  logPromotion,
  onePerTitle,
  spotlightCards,
  type EventItem,
  type Interest,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { asOfNextDate, dayRange, startOfDay, weekendRange } from '@/lib/dates';
import { useSaved } from '@/lib/saved';
import { getFriendsGoing } from '@/lib/social';
import { bannerText, useSeason, useTheme, type ServerTheme } from '@/lib/theme';

type ChipKey = 'forYou' | 'tonight' | 'weekend' | 'food' | 'music' | 'family' | 'free';
const CHIPS: { key: ChipKey; label: () => string }[] = [
  { key: 'forYou', label: () => t('home.chipForYou') },
  { key: 'tonight', label: () => t('home.chipTonight') },
  { key: 'weekend', label: () => t('home.chipWeekend') },
  { key: 'food', label: () => t('home.chipFood') },
  { key: 'music', label: () => t('home.chipMusic') },
  { key: 'family', label: () => t('home.chipFamily') },
  { key: 'free', label: () => t('home.chipFree') },
];
/** A Spotlight card: paid (promotionId, labeled Sponsored) or a big upcoming event filling an open position. */
type Spot = { event: EventItem; promotionId?: string };

const CHIP_CATEGORY: Partial<Record<ChipKey, string>> = { food: 'festivals', music: 'entertainment', family: 'family' };

export default function HomeScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { theme } = useSeason();
  const { lang } = useI18n();
  const { profile, user } = useAuth();
  const [chip, setChip] = useState<ChipKey>('forYou');
  const interests = (profile?.interests ?? []) as Interest[];

  const top = useAsync(async () => {
    const now = new Date();
    const [live, ranked, tba, promos] = await Promise.all([
      getLiveNow(10),
      getTrendingRanked({ from: now, to: new Date(now.getTime() + 30 * 86_400_000) }, 15),
      getDateTba(),
      getPromotions().catch(() => []),
    ]);
    const ok = (e: EventItem) => !isPast(e) && e.status !== 'cancelled';
    // The real ranking, never paid. Open Spotlight cards take the next biggest events, ones not already listed.
    const trending = ranked.slice(0, 5);
    const listed = new Set(trending.map((r) => r.event.id));
    const spotlight: Spot[] = spotlightCards(
      promos.filter((x) => ok(x.event)),
      ranked.slice(5).map((r) => r.event).filter((e) => ok(e) && !listed.has(e.id)),
    );
    const friends = await getFriendsGoing([...spotlight.map((s) => s.event.id), ...trending.map((r) => r.event.id)]);
    return { live, spotlight, trending, tba, friends };
  }, [theme.season, lang, user?.id ?? null]);

  const list = useAsync(() => chipEvents(chip, interests), [chip, interests.join(','), user?.id ?? null]);

  const first = useRef(true);
  const reloadTop = top.reload;
  const reloadList = list.reload;
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      reloadTop();
      reloadList();
    }, [reloadTop, reloadList]),
  );

  // Back to the app after a while: fresh lists, so anything that has ended is gone.
  useEffect(() => {
    let left = Date.now();
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') {
        left = Date.now();
        return;
      }
      if (Date.now() - left > 5 * 60_000) {
        reloadTop();
        reloadList();
      }
    });
    return () => sub.remove();
  }, [reloadTop, reloadList]);

  const refreshing = top.refreshing || list.refreshing;
  const onRefresh = () => {
    top.refresh();
    list.refresh();
  };

  const art = theme.holiday ?? theme.season;

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
    <ScrollView
      style={{ flex: 1, backgroundColor: p.bg }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingTop: insets.top + Spacing.two, paddingBottom: insets.bottom + TAB_BAR_SPACE }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={p.muted} />}>
      {/* Header: logo, the name in two tones, Dearborn's weather */}
      <View style={styles.header}>
        <Image source={require('@/assets/images/logo-mark.png')} style={styles.logo} tintColor={p.dark ? WORDMARK.dark.dearborn : WORDMARK.light.dearborn} contentFit="contain" accessibilityIgnoresInvertColors accessibilityElementsHidden />
        <View style={{ flex: 1 }}>
          <Wordmark size={24} dark={p.dark} />
        </View>
        <WeatherChip />
      </View>

      {/* Search */}
      <Pressable
        onPress={() => router.push('/search')}
        accessibilityRole="search"
        accessibilityLabel={t('home.search')}
        style={[styles.search, { backgroundColor: p.card, borderColor: p.line }]}>
        <SymbolView name="magnifyingglass" tintColor={p.muted} size={17} />
        <Text variant="body" color="muted">
          {t('home.searchPlaceholder')}
        </Text>
      </Pressable>

      {/* Chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={hScrollStyles().scroller} contentContainerStyle={styles.chips} accessibilityRole="tablist">
        {CHIPS.map((c) => (
          <View key={c.key} style={hScrollStyles().item}>
            <Chip tab label={c.label()} selected={chip === c.key} onPress={() => setChip(c.key)} />
          </View>
        ))}
      </ScrollView>

      {/* A chip other than For you: its results right here, in place of the sections below. */}
      {chip !== 'forYou' ? (
        <View style={styles.section}>
          <SectionHeader title={CHIPS.find((c) => c.key === chip)!.label()} />
          <View style={{ paddingHorizontal: Spacing.gutter, gap: 10 }}>
            {list.loading ? (
              [0, 1, 2, 3].map((i) => <Skeleton key={i} height={84} radius={Radius.card} />)
            ) : list.error && !list.data ? (
              <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={list.refresh} icon="wifi.exclamationmark" />
            ) : list.data?.length ? (
              list.data.map((e) => <EventRow key={e.id} event={e} />)
            ) : (
              <ChipEmpty chip={chip} onPick={setChip} />
            )}
          </View>
        </View>
      ) : null}

      {/* Live right now */}
      {chip === 'forYou' && top.data?.live.length ? (
        <View style={styles.section}>
          <SectionHeader title={t('home.liveNow')} live />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={hScrollStyles().scroller} contentContainerStyle={styles.rail}>
            {top.data.live.map((e) => (
              <View key={e.id} style={hScrollStyles().item}>
                <LiveCard event={e} />
              </View>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* Trending */}
      {chip === 'forYou' ? (
      <View style={styles.section}>
        <SectionHeader title={t('home.trending')} action={t('common.seeAll')} onAction={() => router.push('/trending')} />
        {top.loading && !top.data ? (
          <View style={{ paddingHorizontal: Spacing.gutter, gap: 12 }}>
            <Skeleton height={240} radius={Radius.xl} />
          </View>
        ) : top.error && !top.data ? (
          <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={top.refresh} icon="wifi.exclamationmark" />
        ) : top.data?.trending.length || top.data?.spotlight.length ? (
          <View style={{ gap: 10 }}>
            {top.data.spotlight.length ? <Spotlight cards={top.data.spotlight} friends={top.data.friends} /> : null}
            {top.data.trending.length ? (
              <View style={{ paddingHorizontal: Spacing.gutter, gap: 8 }}>
                {top.data.trending.map((r, i) => (
                  <TrendCard key={r.event.id} full event={r.event} label={t('home.rankBadge', { rank: r.rank ?? i + 1 })} friends={top.data!.friends.get(r.event.id)} />
                ))}
              </View>
            ) : null}
            {top.data.spotlight.some((s) => s.promotionId) ? (
              <Text variant="caption" color="muted" style={{ paddingHorizontal: Spacing.gutter }}>
                {t('home.sponsoredNote')}
              </Text>
            ) : null}
          </View>
        ) : (
          <StateMessage title={t('trending.empty')} />
        )}
      </View>
      ) : null}

      {/* Picks for you */}
      {chip === 'forYou' ? (
      <View style={styles.section}>
        <SectionHeader title={t('home.picks')} />
        <View style={{ paddingHorizontal: Spacing.gutter, gap: 10 }}>
          {list.loading && !list.data ? (
            [0, 1, 2].map((i) => <Skeleton key={i} height={84} radius={Radius.card} />)
          ) : list.error && !list.data ? (
            <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={list.refresh} icon="wifi.exclamationmark" />
          ) : list.data?.length ? (
            list.data.slice(0, 8).map((e) => <EventRow key={e.id} event={e} />)
          ) : (
            <StateMessage title={t('home.picksEmpty')} />
          )}
        </View>
      </View>
      ) : null}

      {/* The season's collection: below the first screen, after Picks */}
      {chip === 'forYou' ? <SeasonBanner theme={theme} art={art} /> : null}

      {/* Date TBA */}
      {chip === 'forYou' && top.data?.tba.length ? <TbaSection events={top.data.tba} /> : null}
    </ScrollView>
      {/* The opening flourish, once the season is known (not the offline fallback). */}
      {theme.source !== 'fallback' ? <FallingLeaves theme={art} /> : null}
    </View>
  );
}

/** Events for the selected chip. For you: what the account's activity and interests suggest. */
async function chipEvents(chip: ChipKey, interests: Interest[]): Promise<EventItem[]> {
  const now = new Date();
  if (chip === 'forYou') {
    const picks = await getPicks(interests, 8);
    if (picks.length) return bySoonest(onePerTitle(picks));
    return bySoonest(onePerTitle(await getEvents({ from: now, to: new Date(now.getTime() + 14 * 86_400_000), kinds: ['event'], orderBy: 'popular', limit: 30 })).slice(0, 8));
  }
  // Months-long runs (museum exhibits listed as one span) would fill every list; the chips show dated events.
  const dated = (list: EventItem[]) => bySoonest(onePerTitle(list.filter((e) => e.status !== 'cancelled' && !isLongRun(e)))).slice(0, 20);
  if (chip === 'tonight') return dated(await getEvents({ from: now, to: startOfDay(now, 1), kinds: ['event'], limit: 80 }));
  if (chip === 'weekend') return dated(await getEvents({ ...weekendRange(now), kinds: ['event'], orderBy: 'popular', limit: 80 }));
  const range = { from: now, to: new Date(now.getTime() + 30 * 86_400_000) };
  if (chip === 'free') {
    const all = await getEvents({ ...range, kinds: ['event'], limit: 150 });
    return dated(all.filter((e) => e.is_free || /^free$/i.test(e.price_text?.trim() ?? '')));
  }
  const { data: cat } = await (await import('@/lib/supabase')).supabase.from('categories').select('id').eq('slug', CHIP_CATEGORY[chip]!).maybeSingle();
  return cat ? dated(await getEvents({ ...range, kinds: ['event'], categoryIds: [cat.id], orderBy: 'popular', limit: 80 })) : [];
}

/** Soonest first: by each event's next date (a series counts from its next session). */
function bySoonest(list: EventItem[]): EventItem[] {
  const next = (e: EventItem) => (e.starts_at ? new Date(asOfNextDate(e).starts_at).getTime() : Number.MAX_SAFE_INTEGER);
  return [...list].sort((a, b) => next(a) - next(b));
}

/** One listing that spans more than two days with no separate dates (an exhibit running for months). */
function isLongRun(e: EventItem): boolean {
  if (e.sessions?.length || !e.starts_at) return false;
  return new Date(e.ends_at ?? e.starts_at).getTime() - new Date(e.starts_at).getTime() > 2 * 86_400_000;
}

const EMPTY: Record<Exclude<ChipKey, 'forYou'>, { icon: SFSymbol; next: ChipKey }> = {
  tonight: { icon: 'moon.stars.fill', next: 'weekend' },
  weekend: { icon: 'sun.max.fill', next: 'forYou' },
  food: { icon: 'fork.knife', next: 'weekend' },
  music: { icon: 'music.note', next: 'weekend' },
  family: { icon: 'figure.2.and.child.holdinghands', next: 'weekend' },
  free: { icon: 'gift.fill', next: 'weekend' },
};

/** Nothing for this chip yet: a playful card and one tap to something that is on. */
function ChipEmpty({ chip, onPick }: { chip: ChipKey; onPick: (c: ChipKey) => void }) {
  const p = useTheme();
  if (chip === 'forYou') return null;
  const e = EMPTY[chip];
  return (
    <View style={[styles.empty, { backgroundColor: p.card, borderColor: p.line, borderWidth: 1 }]}>
      <View style={[styles.emptyIcon, { backgroundColor: p.chip }]}>
        <SymbolView name={e.icon} tintColor={p.accentText} size={30} />
      </View>
      <Text variant="headline" style={{ textAlign: 'center' }}>
        {t(`home.empty.${chip}.title` as never)}
      </Text>
      <Text variant="small" color="muted" style={{ textAlign: 'center' }}>
        {t(`home.empty.${chip}.body` as never)}
      </Text>
      <Pressable onPress={() => onPick(e.next)} accessibilityRole="button" style={[styles.emptyBtn, { backgroundColor: p.accent }]}>
        <Text variant="smallStrong" style={{ color: p.onAccent }}>
          {e.next === 'forYou' ? t('home.empty.seePicks') : t('home.empty.seeWeekend')}
        </Text>
      </Pressable>
    </View>
  );
}

function SeasonBanner({ theme, art }: { theme: ServerTheme; art: string }) {
  const { isRTL } = useI18n();
  const banner = bannerText(theme);
  if (!banner) return <Skeleton height={128} radius={Radius.xl} style={{ marginHorizontal: Spacing.gutter, marginTop: 20 }} />;
  const c = bannerColors(art, theme.accent);
  const w = theme.holiday_window;
  const eyebrow = w ? `${banner.eyebrow} · ${dayRange(w.start, w.end)}`.toLocaleUpperCase() : banner.eyebrow;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/collections/[key]', params: { key: theme.collection } })}
      accessibilityRole="button"
      accessibilityLabel={`${banner.title}. ${t('home.exploreCollection')}`}
      style={({ pressed }) => [styles.banner, { backgroundColor: c.bg, opacity: pressed ? 0.92 : 1 }]}>
      <SeasonArt art={art} rtl={isRTL} />
      <Text variant="eyebrow" style={{ color: c.fg }} maxFontSizeMultiplier={1.6}>
        {eyebrow}
      </Text>
      <Text variant="headline" style={{ color: c.fg, marginTop: 4, maxWidth: '60%' }} numberOfLines={4} maxFontSizeMultiplier={1.6}>
        {banner.title}
      </Text>
      <Text variant="caption" style={{ color: c.fg, marginTop: 8, fontWeight: 700 }} maxFontSizeMultiplier={1.6}>
        {t('home.exploreCollection')}
      </Text>
    </Pressable>
  );
}

/**
 * Spotlight: big cards that swipe sideways, 1st position first. A paid card counts a view in its sponsor's report
 * once it's on screen (once per person per day, server side), so only cards people actually reach are counted.
 */
function Spotlight({ cards, friends }: { cards: Spot[]; friends: Awaited<ReturnType<typeof getFriendsGoing>> }) {
  const p = useTheme();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  // The next card peeks in from the side, so it's clear the row swipes.
  const cardWidth = Math.min(width - Spacing.gutter * 2 - (cards.length > 1 ? 28 : 0), 520);
  const step = cardWidth + 10;
  const shown = cards[Math.min(index, cards.length - 1)];
  useEffect(() => {
    if (shown?.promotionId) logPromotion(shown.promotionId, 'impression');
  }, [shown?.promotionId]);
  const settle = (x: number) => setIndex(Math.max(0, Math.min(cards.length - 1, Math.round(x / step))));
  return (
    <View style={{ gap: 8 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={step}
        disableIntervalMomentum
        style={hScrollStyles().scroller}
        contentContainerStyle={{ gap: 10, paddingHorizontal: Spacing.gutter }}
        onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.x)}>
        {cards.map((s, i) => (
          <View
            key={s.event.id}
            style={[hScrollStyles().item, { width: cardWidth }]}
            accessibilityHint={cards.length > 1 ? t('home.spotlightHint', { n: i + 1, total: cards.length }) : undefined}>
            <HeroCard compact event={s.event} badge={s.promotionId ? t('home.sponsored') : t('home.dontMiss')} friends={friends.get(s.event.id)} />
          </View>
        ))}
      </ScrollView>
      {cards.length > 1 ? (
        <View style={styles.dots} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {cards.map((s, i) => (
            <View key={s.event.id} style={[styles.dot, { backgroundColor: i === index ? p.text : p.line, width: i === index ? 18 : 6 }]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function TbaSection({ events }: { events: EventItem[] }) {
  const p = useTheme();
  const { statuses, setStatus } = useSaved();
  return (
    <View style={styles.section}>
      <SectionHeader title={t('home.dateTbaTitle')} />
      <Text variant="small" color="muted" style={{ paddingHorizontal: Spacing.gutter, marginTop: -6 }}>
        {t('home.dateTbaSub')}
      </Text>
      <View style={{ paddingHorizontal: Spacing.gutter, gap: 10 }}>
        {events.slice(0, 4).map((e) => {
          const on = statuses.has(e.id);
          const label = on ? t('ev.notifyOn') : t('ev.notifyWhenSet');
          const toggle = () => setStatus(e.id, on ? null : 'interested');
          return (
            <EventRow
              key={e.id}
              event={e}
              actions={[{ name: 'notify', label, run: toggle }]}
              right={
                <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} style={[styles.notify, { backgroundColor: on ? p.chip : p.activeBg }]}>
                  <SymbolView name={on ? 'bell.fill' : 'bell'} tintColor={on ? p.text : p.activeText} size={16} />
                </Pressable>
              }
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: Spacing.gutter },
  logo: { width: 36, height: 36 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  banner: { marginTop: 20, marginHorizontal: Spacing.gutter, minHeight: 128, borderRadius: Radius.xl, overflow: 'hidden', paddingHorizontal: 20, paddingVertical: 18, justifyContent: 'center' },
  search: { marginTop: 12, marginHorizontal: Spacing.gutter, minHeight: 46, borderRadius: 16, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18 },
  chips: { gap: 8, paddingHorizontal: Spacing.gutter, paddingTop: 10 },
  section: { marginTop: 18, gap: 10 },
  rail: { gap: 10, paddingHorizontal: Spacing.gutter },
  tbaCard: { width: 196, padding: 14, gap: 8, borderRadius: Radius.card, borderWidth: 1 },
  empty: { alignItems: 'center', gap: 10, padding: 24, borderRadius: Radius.xl },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyBtn: { minHeight: 44, paddingHorizontal: 20, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  notify: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { height: 6, borderRadius: 3 },
});
