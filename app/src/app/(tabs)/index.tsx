/**
 * Home (docs/v2-spec/docs/03-screens.md, design/reference/Main.dc.html). In order: header, the season or holiday
 * headline, search, chips, Live right now, Trending (on the first screen: the top spot is the paid Featured
 * placement when one runs, labeled Sponsored; then Boosts; then the real ranking), the season banner, Your circle is
 * going, Picks for you (the chips filter it), Coming back next year (Date TBA).
 */
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventRow, friendsLine, HeroCard, LiveCard, TrendCard, type FriendsGoing } from '@/components/event-card';
import { SeasonArt, bannerColors } from '@/components/season-art';
import { WeatherChip } from '@/components/weather-chip';
import { FallingLeaves } from '@/components/falling-leaves';
import { Text } from '@/components/themed-text';
import { AvatarStack, Button, Card, Chip, IconButton, SectionHeader, Skeleton, StateMessage } from '@/components/ui';
import { App } from '@/constants/app';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { hScrollStyles, t, useI18n } from '@/i18n';
import {

  eventText,
  getDateTba,
  getEvents,
  getEventsByIds,
  getLiveNow,
  isPast,
  getPicks,
  getPromotions,
  getTrendingRanked,
  logPromotion,
  onePerTitle,
  type EventItem,
  type Interest,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { asOfNextDate, dayRange, startOfDay, weekendRange } from '@/lib/dates';
import { useSaved } from '@/lib/saved';
import { getCircleFeed, getFriendsGoing } from '@/lib/social';
import { bannerText, useSeason, useTheme, type ServerTheme } from '@/lib/theme';
import { useUnreadActivity } from '@/lib/activity-feed';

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
/** A Trending spot: paid (promotionId, shown as Sponsored) or earned (its real rank). */
type Slot = { event: EventItem; rank?: number; promotionId?: string };
const slotLabel = (s: Slot, place: number) => (s.promotionId ? t('home.sponsored') : t('home.rankBadge', { rank: s.rank ?? place }));

const CHIP_CATEGORY: Partial<Record<ChipKey, string>> = { food: 'festivals', music: 'entertainment', family: 'family' };

export default function HomeScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { theme } = useSeason();
  const { lang } = useI18n();
  const { profile, user } = useAuth();
  const unread = useUnreadActivity();
  const [chip, setChip] = useState<ChipKey>('forYou');
  const interests = (profile?.interests ?? []) as Interest[];

  const top = useAsync(async () => {
    const now = new Date();
    const [live, ranked, tba, promos] = await Promise.all([
      getLiveNow(10),
      getTrendingRanked({ from: now, to: new Date(now.getTime() + 30 * 86_400_000) }, 6),
      getDateTba(theme.season),
      getPromotions().catch(() => ({ featured: [], boosted: [] })),
    ]);
    const ok = (e: EventItem) => !isPast(e) && e.status !== 'cancelled';
    const featured = promos.featured.filter((x) => ok(x.event));
    const sponsor = featured.length ? featured[Math.floor(Math.random() * featured.length)] : null;
    const seen = new Set(sponsor ? [sponsor.event.id] : []);
    const boosts = promos.boosted.filter((x) => ok(x.event) && !seen.has(x.event.id) && (seen.add(x.event.id), true));
    const trending: Slot[] = [
      ...(sponsor ? [{ event: sponsor.event, promotionId: sponsor.promotionId }] : []),
      ...boosts.map((x) => ({ event: x.event, promotionId: x.promotionId })),
      ...ranked.filter((r) => !seen.has(r.event.id)).map((r) => ({ event: r.event, rank: r.rank })),
    ].slice(0, 6);
    const feed = await getCircleFeed().catch(() => []);
    const circleIds = [...new Set(feed.filter((f) => f.kind === 'going' && f.event_id).map((f) => f.event_id as string))].slice(0, 3);
    const [friends, circleEvents] = await Promise.all([getFriendsGoing([...trending.map((r) => r.event.id), ...circleIds]), getEventsByIds(circleIds)]);
    return { live, trending, tba, friends, circleEvents: circleEvents.filter((e) => !isPast(e)) };
  }, [theme.season, lang, user?.id ?? null]);
  // Sponsored spots on screen count as a view in the sponsor's report (one per person per day, server side).
  const shownPromos = (top.data?.trending ?? []).flatMap((s) => (s.promotionId ? [s.promotionId] : [])).join(',');
  useEffect(() => {
    for (const id of shownPromos ? shownPromos.split(',') : []) logPromotion(id, 'impression');
  }, [shownPromos]);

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

  const refreshing = top.refreshing || list.refreshing;
  const onRefresh = () => {
    top.refresh();
    list.refresh();
  };

  const banner = bannerText(theme);
  const art = theme.holiday ?? theme.season;

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
    <ScrollView
      style={{ flex: 1, backgroundColor: p.bg }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingTop: insets.top + Spacing.two, paddingBottom: Spacing.six }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={p.muted} />}>
      {/* Header */}
      <View style={styles.header}>
        <Image source={require('@/assets/images/logo-mark.png')} style={styles.logo} tintColor={p.text} contentFit="contain" accessibilityRole="image" accessibilityLabel={App.name} />
        <View style={{ flex: 1 }} />
        <IconButton icon="bell" label={unread > 0 ? t('home.notificationsNew') : t('home.notifications')} badge={unread > 0} onPress={() => router.push('/activity')} />
        <WeatherChip />
      </View>

      {banner?.headline ? (
        <Text variant="display" style={styles.headline} accessibilityRole="header">
          {banner.headline}
        </Text>
      ) : (
        <Skeleton height={66} style={{ marginHorizontal: Spacing.gutter, marginTop: 10, width: '70%' }} />
      )}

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
        ) : top.data?.trending.length ? (
          <View style={{ gap: 10 }}>
            <View style={{ paddingHorizontal: Spacing.gutter }}>
              <HeroCard
                compact
                event={top.data.trending[0].event}
                badge={slotLabel(top.data.trending[0], 1)}
                friends={top.data.friends.get(top.data.trending[0].event.id)}
              />
            </View>
            {top.data.trending.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={hScrollStyles().scroller} contentContainerStyle={styles.rail}>
                {top.data.trending.slice(1).map((s, i) => (
                  <View key={s.event.id} style={hScrollStyles().item}>
                    <TrendCard event={s.event} label={slotLabel(s, i + 2)} friends={top.data!.friends.get(s.event.id)} />
                  </View>
                ))}
              </ScrollView>
            ) : null}
            {top.data.trending.some((s) => s.promotionId) ? (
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

      {chip === 'forYou' ? <SeasonBanner theme={theme} art={art} /> : null}

      {/* Your circle */}
      {chip === 'forYou' ? <CircleSection friends={top.data?.friends} events={top.data?.circleEvents ?? []} /> : null}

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

function CircleSection({ friends, events }: { friends?: Map<string, FriendsGoing>; events: EventItem[] }) {
  const p = useTheme();
  const { user } = useAuth();
  const going = events.filter((e) => friends?.get(e.id)?.count);
  return (
    <View style={styles.section}>
      <Card style={{ marginHorizontal: Spacing.gutter, gap: Spacing.three }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text variant="section">{t('home.circleGoing')}</Text>
          <Pressable onPress={() => router.navigate('/circle')} accessibilityRole="button" hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text variant="smallStrong" color="accentText">
              {t('common.seeAll')}
            </Text>
          </Pressable>
        </View>
        {going.length ? (
          going.map((e) => {
            const f = friends!.get(e.id)!;
            return (
              <Pressable key={e.id} onPress={() => router.push({ pathname: '/event/[id]', params: { id: e.id } })} accessibilityRole="button" style={styles.circleRow}>
                <AvatarStack people={f.people} extra={Math.max(0, f.count - f.people.length)} size={30} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="smallStrong" numberOfLines={2}>
                    {eventText(e).title}
                  </Text>
                  <Text variant="caption" style={{ color: p.teal, fontWeight: 600 }} numberOfLines={1}>
                    {friendsLine(f)}
                  </Text>
                </View>
              </Pressable>
            );
          })
        ) : (
          <Text variant="small" color="muted">
            {user ? t('home.circleEmpty') : t('ev.signInFriends')}
          </Text>
        )}
        <Button
          label={user ? t('home.startPlan') : t('me.signIn')}
          onPress={() => (user ? router.push('/plans/new') : router.push('/sign-in'))}
          style={{ backgroundColor: p.accent }}
        />
      </Card>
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
  logo: { width: 42, height: 42 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  headline: { marginTop: 10, paddingHorizontal: Spacing.gutter, fontSize: 28, lineHeight: 33 },
  banner: { marginTop: 20, marginHorizontal: Spacing.gutter, minHeight: 128, borderRadius: Radius.xl, overflow: 'hidden', paddingHorizontal: 20, paddingVertical: 18, justifyContent: 'center' },
  search: { marginTop: 12, marginHorizontal: Spacing.gutter, minHeight: 46, borderRadius: 16, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18 },
  chips: { gap: 8, paddingHorizontal: Spacing.gutter, paddingTop: 10 },
  section: { marginTop: 18, gap: 10 },
  rail: { gap: 10, paddingHorizontal: Spacing.gutter },
  tbaCard: { width: 196, padding: 14, gap: 8, borderRadius: Radius.card, borderWidth: 1 },
  empty: { alignItems: 'center', gap: 10, padding: 24, borderRadius: Radius.xl },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyBtn: { minHeight: 44, paddingHorizontal: 20, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  circleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  notify: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
