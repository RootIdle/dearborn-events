/**
 * Discover's social-feed pieces: stories, Pick of the day, Fact of the day, your next plan, and feed cards.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { priceOf } from '@/components/event-card';
import { EventArtwork } from '@/components/event-artwork';
import { LikeButton } from '@/components/like-button';
import { SaveButton } from '@/components/save-button';
import { ThemedText } from '@/components/themed-text';
import { Brand, CardShadow, CategoryArt, DefaultArt, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { categoryName, hScrollStyles, t, type TKey } from '@/i18n';
import { eventStory, eventText, type EventItem } from '@/lib/api';
import { expectLine, expectations } from '@/lib/expect';
import { seasonOf } from '@/lib/season';
import { dateBadge, dayKey, formatCardWhen, compactWhen, formatTime, isHappeningNow } from '@/lib/dates';
import { useLikes } from '@/lib/likes';
import { shareEvent } from '@/lib/share';

/** The line under an event: its own words if it has a short opening line, otherwise its facts. */
const cardLine = (e: EventItem) => eventText(e).tagline ?? expectLine(expectations(e, { withPrice: true }));

const open = (e: EventItem) => router.push({ pathname: '/event/[id]', params: { id: e.id } });
const placeOf = (e: EventItem) => e.venue?.name ?? e.location_text?.split(',')[0] ?? null;

/** Days since 1970 for the Dearborn calendar day containing `d` (dayKey is "MM/DD/YYYY"). */
function detroitDay(d: Date | string): number {
  const [m, day, y] = dayKey(d).split('/').map(Number);
  return Math.round(Date.UTC(y, m - 1, day) / 86_400_000);
}

/** Same number all day, a different one tomorrow: drives Pick of the day and Fact of the day. */
export function dayNumber(d = new Date()): number {
  return detroitDay(d);
}

// Everything already listed when the app launched counts as existing; NEW marks what arrived since.
const LAUNCH_IMPORT = Date.parse('2026-10-23T00:00:00-04:00');
/** Added in the last 3 days. Call while loading data (it reads the clock), not during render. */
export function isNewEvent(e: EventItem, now = Date.now()): boolean {
  const created = Date.parse(e.created_at);
  return created > LAUNCH_IMPORT && now - created < 3 * 86_400_000;
}

// ---------------------------------------------------------------------------
// Stories: round "what's on soon" bubbles, Instagram-style
// ---------------------------------------------------------------------------

/** Pinned reminders (flagged by the importer): a symbol and a short label instead of artwork. */
const REMINDERS: [RegExp, SFSymbol, TKey, [string, string]][] = [
  [/first day of spring/i, 'camera.macro', 'reminders.spring', ['#F4A6C1', '#7BC67E']],
  [/first day of summer/i, 'sun.max.fill', 'reminders.summer', ['#FFB627', '#FF7A3D']],
  [/first day of fall/i, 'leaf.fill', 'reminders.fall', ['#E0712C', '#B5432A']],
  [/first day of winter/i, 'snowflake', 'reminders.winter', ['#7FC8F8', '#3A7BD5']],
  [/daylight saving time ends/i, 'clock.arrow.circlepath', 'reminders.clocksBack', ['#8E7CC3', '#4B3F8F']],
  [/daylight saving time (begins|starts)/i, 'clock.arrow.circlepath', 'reminders.clocksAhead', ['#8E7CC3', '#4B3F8F']],
  [/early voting/i, 'checkmark.square.fill', 'reminders.earlyVoting', ['#3A7BD5', '#C8102E']],
  [/election/i, 'checkmark.seal.fill', 'reminders.vote', ['#3A7BD5', '#C8102E']],
  [/school/i, 'graduationcap.fill', 'reminders.noSchool', ['#2BB3A3', '#1D6F8A']],
];

export function reminderOf(e: EventItem) {
  const r = e.important ? REMINDERS.find(([re]) => re.test(e.title)) : undefined;
  return r ? { icon: r[1], label: t(r[2]), colors: r[3] } : null;
}

/** Under a bubble: the day on top, the time (or what it is) under it, one short line each. */
function StoryLabel({ top, bottom }: { top: string; bottom?: string }) {
  return (
    <View style={styles.storyLabelBox}>
      <ThemedText style={styles.storyDay} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {top}
      </ThemedText>
      {bottom ? (
        <ThemedText style={styles.storyTime} themeColor="textSecondary" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {bottom}
        </ThemedText>
      ) : null}
    </View>
  );
}

export function StoriesRow({ events }: { events: EventItem[] | undefined }) {
  const theme = useTheme();
  if (!events?.length) return null;
  return (
    <View style={{ gap: Spacing.two + 2 }}>
      <ThemedText style={[styles.kicker, { paddingHorizontal: Spacing.three + 4 }]} themeColor="textSecondary">
        {t('discover.stories')}
      </ThemedText>
      <ScrollView horizontal style={hScrollStyles().scroller} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.storiesRow}>
        {events.map((e) => {
          const reminder = reminderOf(e);
          if (reminder) {
            return (
              <Pressable key={e.id} onPress={() => open(e)} style={({ pressed }) => [styles.story, { opacity: pressed ? 0.75 : 1 }]}>
                <LinearGradient colors={reminder.colors} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={styles.ring}>
                  <View style={[styles.ringGap, { backgroundColor: theme.background }]}>
                    <LinearGradient colors={reminder.colors} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={[styles.storyArt, styles.reminderArt]}>
                      <SymbolView name={reminder.icon} tintColor="#fff" size={28} />
                    </LinearGradient>
                  </View>
                </LinearGradient>
                <StoryLabel top={reminder.label} bottom={compactWhen(e.starts_at, true).day} />
              </Pressable>
            );
          }
          const live = isHappeningNow(e);
          const when = compactWhen(e.starts_at, e.all_day);
          return (
            <Pressable key={e.id} onPress={() => open(e)} style={({ pressed }) => [styles.story, { opacity: pressed ? 0.75 : 1 }]}>
              <LinearGradient colors={live ? ['#E0245E', Brand.amber] : (seasonOf(e)?.ring ?? [Brand.amber, Brand.tealLight])} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={styles.ring}>
                <View style={[styles.ringGap, { backgroundColor: theme.background }]}>
                  <EventArtwork event={e} style={styles.storyArt} iconSize={24} />
                </View>
              </LinearGradient>
              {live ? (
                <View style={styles.liveTag}>
                  <ThemedText style={styles.liveTagText}>{t('discover.now')}</ThemedText>
                </View>
              ) : null}
              {live ? (
                <StoryLabel top={e.ends_at ? t('dates.until', { time: formatTime(e.ends_at) }) : t('discover.now')} />
              ) : (
                <StoryLabel top={when.day} bottom={when.time} />
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Pick of the day: one big poster, a new one every day
// ---------------------------------------------------------------------------

export type PickLabel = 'pickTonight' | 'pickToday' | 'pickWeekend' | 'pickOfDay';

/** `cardHeight`: set by Discover so the whole card fits on the first screen; otherwise sized by width. */
export function PickOfDay({ event, label = 'pickOfDay', cardHeight }: { event: EventItem | undefined; label?: PickLabel; cardHeight?: number }) {
  const { width } = useWindowDimensions();
  if (!event) return null;
  const price = priceOf(event);
  return (
    <Pressable onPress={() => open(event)} style={({ pressed }) => [styles.pad, { gap: Spacing.two, transform: [{ scale: pressed ? 0.985 : 1 }] }]}>
      <ThemedText style={styles.pickIntro} themeColor="textSecondary">
        {t('discover.pickIntro')}
      </ThemedText>
      {/* Flyers often carry their own text, so ours sits in a panel under the image, never on top of it. */}
      <View style={[styles.pick, { height: cardHeight ?? Math.min(540, (width - 40) * 1.4) }]}>
        <EventArtwork event={event} style={styles.pickArt} iconSize={90}>
          <View style={styles.pickBadge}>
            <SymbolView name="star.fill" tintColor={Brand.ink} size={12} />
            <ThemedText style={styles.pickBadgeText}>{t(`discover.${label}`)}</ThemedText>
          </View>
        </EventArtwork>
        <View style={styles.pickBody}>
          <ThemedText style={styles.pickWhen}>{[formatCardWhen(event), price === t('common.free') ? price : null].filter(Boolean).join(' · ')}</ThemedText>
          <ThemedText style={styles.pickTitle} numberOfLines={2}>
            {eventText(event).title}
          </ThemedText>
          {cardLine(event) ? (
            <ThemedText style={styles.pickWhy} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
              {cardLine(event)}
            </ThemedText>
          ) : null}
          <View style={styles.pickActions}>
            <LikeButton eventId={event.id} count={event.likes} light />
            <View style={styles.pickCta}>
              <ThemedText style={styles.pickCtaText}>{t('discover.pickCta')}</ThemedText>
              <SymbolView name="arrow.forward" tintColor={Brand.ink} size={13} />
            </View>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Fact of the day
// ---------------------------------------------------------------------------

export function FactOfDay({ event }: { event: EventItem | undefined }) {
  const theme = useTheme();
  const fact = event ? eventStory(event).funFact : null;
  if (!event || !fact) return null;
  return (
    <Pressable onPress={() => open(event)} style={({ pressed }) => [styles.pad, { opacity: pressed ? 0.85 : 1 }]}>
      <View style={[styles.fact, { backgroundColor: theme.featured }]}>
        <View style={styles.factTop}>
          <View style={styles.factIcon}>
            <SymbolView name="lightbulb.fill" tintColor={Brand.ink} size={16} />
          </View>
          <ThemedText style={[styles.kicker, { color: theme.tint }]}>{t('discover.factOfDay')}</ThemedText>
        </View>
        <ThemedText style={styles.factText}>{fact}</ThemedText>
        <View style={styles.factFrom}>
          <ThemedText style={styles.factEvent} themeColor="textSecondary">
            {eventText(event).title}
          </ThemedText>
          <SymbolView name="chevron.forward" tintColor={theme.textTertiary} size={12} />
        </View>
      </View>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Your next plan: a countdown to the soonest saved event
// ---------------------------------------------------------------------------

export function NextPlan({ event }: { event: EventItem | undefined }) {
  const theme = useTheme();
  if (!event) return null;
  const days = detroitDay(event.starts_at) - detroitDay(new Date());
  const when = days <= 0 ? t('discover.nextPlanToday') : days === 1 ? t('discover.nextPlanTomorrow') : t('discover.nextPlanIn', { count: days });
  return (
    <Pressable onPress={() => open(event)} style={({ pressed }) => [styles.pad, { opacity: pressed ? 0.85 : 1 }]}>
      <View style={[styles.next, { backgroundColor: theme.tint }]}>
        <EventArtwork event={event} style={styles.nextArt} iconSize={20} />
        <View style={{ flex: 1, gap: 1 }}>
          <ThemedText style={styles.nextLabel}>{`${t('discover.nextPlan')} · ${when}`}</ThemedText>
          <ThemedText style={styles.nextTitle}>{eventText(event).title}</ThemedText>
        </View>
        <SymbolView name="chevron.forward" tintColor="rgba(255,255,255,0.8)" size={13} />
      </View>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Feed card: photo-first post with likes, going, share and save
// ---------------------------------------------------------------------------

export function FeedCard({ event, fresh = false }: { event: EventItem; fresh?: boolean }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { liked, countFor, toggleLike } = useLikes();
  const art = CategoryArt[event.category?.slug ?? ''] ?? DefaultArt;
  const host = event.organizer?.name ?? event.organizer_name ?? placeOf(event) ?? categoryName(event.category);
  const badge = dateBadge(event.starts_at);
  const likes = countFor(event.id, event.likes);
  const price = priceOf(event);

  // Double-tap the photo to like it, with a heart that pops.
  const lastTap = useRef(0);
  const [pop] = useState(() => new Animated.Value(0));
  const onPhotoPress = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      if (!liked.has(event.id)) toggleLike(event.id);
      pop.setValue(0);
      Animated.sequence([
        Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 12 }),
        Animated.timing(pop, { toValue: 0, delay: 350, duration: 200, useNativeDriver: true }),
      ]).start();
    } else {
      lastTap.current = now;
      setTimeout(() => lastTap.current === now && open(event), 300);
    }
  };

  return (
    <View style={[styles.card, CardShadow, { backgroundColor: theme.surface }]}>
      <Pressable onPress={() => open(event)} style={styles.cardHead}>
        <LinearGradient colors={art.colors} style={styles.avatar}>
          <ThemedText style={styles.avatarText}>{host.charAt(0).toUpperCase()}</ThemedText>
        </LinearGradient>
        <View style={{ flex: 1 }}>
          <ThemedText style={styles.host}>{host}</ThemedText>
          <ThemedText style={styles.hostSub} themeColor="textSecondary">
            {formatCardWhen(event)}
          </ThemedText>
        </View>
        {fresh ? (
          <View style={[styles.newBadge, { backgroundColor: Brand.amber }]}>
            <ThemedText style={styles.newText}>{t('discover.newBadge')}</ThemedText>
          </View>
        ) : null}
      </Pressable>

      <Pressable onPress={onPhotoPress}>
        <EventArtwork event={event} style={{ height: Math.round((width - 40) * 0.78) }} iconSize={72}>
          <View style={styles.dateBadge}>
            <ThemedText style={styles.badgeMonth}>{badge.month}</ThemedText>
            <ThemedText style={styles.badgeDay}>{badge.day}</ThemedText>
          </View>
          {price ? (
            <View style={styles.pricePill}>
              <ThemedText style={styles.priceText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {price}
              </ThemedText>
            </View>
          ) : null}
          <Animated.View pointerEvents="none" style={[styles.heartPop, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
            <SymbolView name="heart.fill" tintColor={Brand.like} size={96} />
          </Animated.View>
        </EventArtwork>
      </Pressable>

      <View style={styles.actions}>
        <LikeButton eventId={event.id} count={event.likes} />
        <Pressable onPress={() => open(event)} hitSlop={10} style={styles.action}>
          <SymbolView name="hand.raised" tintColor={theme.text} size={22} />
          {event.going > 0 ? <ThemedText style={styles.actionCount}>{event.going}</ThemedText> : null}
        </Pressable>
        <Pressable onPress={() => shareEvent(event)} hitSlop={10} accessibilityLabel={t('a11y.share')}>
          <SymbolView name="paperplane" tintColor={theme.text} size={22} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <SaveButton eventId={event.id} variant="plain" size={36} />
      </View>

      <Pressable onPress={() => open(event)} style={styles.caption}>
        <ThemedText style={styles.likesLine}>{likes > 0 ? t('cards.likes', { count: likes }) : t('cards.beFirstLike')}</ThemedText>
        <ThemedText style={styles.cardTitle}>{eventText(event).title}</ThemedText>
        {/* The organizer's own words, or the listing's facts ("Free · All ages · 2 hrs"); one line. */}
        {cardLine(event) ? (
          <ThemedText style={styles.cardWhy} themeColor="textSecondary" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
            {cardLine(event)}
          </ThemedText>
        ) : null}
        {placeOf(event) ? (
          <View style={styles.placeRow}>
            <SymbolView name="mappin" tintColor={theme.textTertiary} size={12} />
            <ThemedText style={styles.place} themeColor="textTertiary">
              {placeOf(event)}
            </ThemedText>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: Spacing.three + 4 },
  kicker: { fontSize: 13, lineHeight: 17, fontWeight: 800, letterSpacing: 1, textTransform: 'uppercase' },

  storiesRow: { paddingHorizontal: Spacing.three + 4, gap: Spacing.three },
  story: { width: 76, alignItems: 'center', gap: 6 },
  ring: { width: 74, height: 74, borderRadius: 37, padding: 3 },
  ringGap: { flex: 1, borderRadius: 34, padding: 2.5 },
  storyArt: { flex: 1, borderRadius: 32 },
  reminderArt: { alignItems: 'center', justifyContent: 'center' },
  liveTag: { position: 'absolute', top: 60, alignSelf: 'center', backgroundColor: '#E0245E', borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 1 },
  liveTagText: { color: '#fff', fontSize: 10, lineHeight: 13, fontWeight: 800, letterSpacing: 0.5 },
  storyLabelBox: { alignItems: 'center', alignSelf: 'stretch' },
  storyDay: { fontSize: 13, lineHeight: 16, fontWeight: 700, textAlign: 'center' },
  storyTime: { fontSize: 12, lineHeight: 15, fontWeight: 500, textAlign: 'center' },

  pick: { borderRadius: Radius.xl + 8, overflow: 'hidden', backgroundColor: Brand.teal },
  pickArt: { flex: 1 },
  pickIntro: { fontSize: 15, lineHeight: 20, fontWeight: 600 },
  pickBadge: { position: 'absolute', top: Spacing.three, start: Spacing.three, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Brand.amber, borderRadius: Radius.pill, paddingHorizontal: 11, paddingVertical: 6 },
  pickBadgeText: { color: Brand.ink, fontSize: 12, lineHeight: 15, fontWeight: 800, letterSpacing: 0.6, textTransform: 'uppercase' },
  pickBody: { paddingHorizontal: Spacing.four - 4, paddingTop: Spacing.three, paddingBottom: Spacing.three + 2, gap: 4 },
  pickWhen: { color: Brand.amber, fontSize: 14, lineHeight: 18, fontWeight: 700 },
  pickTitle: { color: '#fff', fontSize: 24, lineHeight: 29, fontWeight: 800, letterSpacing: -0.5 },
  pickWhy: { color: 'rgba(255,255,255,0.88)', fontSize: 15, lineHeight: 21, fontWeight: 500 },
  pickActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.two },
  pickCta: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderRadius: Radius.pill, paddingHorizontal: 16, paddingVertical: 9 },
  pickCtaText: { color: Brand.ink, fontSize: 15, lineHeight: 19, fontWeight: 700 },

  fact: { borderRadius: Radius.xl, padding: Spacing.three + 2, gap: Spacing.two },
  factTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  factIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: Brand.amber, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-8deg' }] },
  factText: { fontSize: 17, lineHeight: 24, fontWeight: 600 },
  factFrom: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  factEvent: { flexShrink: 1, fontSize: 13, lineHeight: 17, fontWeight: 600 },

  next: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.xl, padding: Spacing.two + 2 },
  nextArt: { width: 52, height: 52, borderRadius: Radius.md },
  nextLabel: { color: Brand.amber, fontSize: 13, lineHeight: 17, fontWeight: 700 },
  nextTitle: { color: '#fff', fontSize: 16, lineHeight: 21, fontWeight: 700 },

  card: { marginHorizontal: Spacing.three + 4, borderRadius: Radius.xl + 4, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + 2, padding: Spacing.three - 4, paddingHorizontal: Spacing.three },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 16, lineHeight: 20, fontWeight: 700 },
  host: { fontSize: 15, lineHeight: 19, fontWeight: 700 },
  hostSub: { fontSize: 13, lineHeight: 17 },
  newBadge: { borderRadius: Radius.pill, paddingHorizontal: 9, paddingVertical: 3 },
  newText: { color: Brand.ink, fontSize: 11, lineHeight: 14, fontWeight: 800, letterSpacing: 0.6 },
  dateBadge: { position: 'absolute', top: Spacing.three, start: Spacing.three, backgroundColor: '#fff', borderRadius: Radius.md, paddingHorizontal: 10, paddingVertical: 5, alignItems: 'center' },
  badgeMonth: { color: Brand.teal, fontSize: 11, lineHeight: 14, fontWeight: 800, letterSpacing: 0.6 },
  badgeDay: { color: Brand.ink, fontSize: 20, lineHeight: 23, fontWeight: 800 },
  pricePill: { position: 'absolute', bottom: Spacing.three, end: Spacing.three, maxWidth: '60%', backgroundColor: 'rgba(10,20,25,0.72)', borderRadius: Radius.pill, paddingHorizontal: 11, paddingVertical: 5 },
  priceText: { color: '#fff', fontSize: 13, lineHeight: 17, fontWeight: 700 },
  heartPop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.four - 4, paddingHorizontal: Spacing.three, paddingTop: Spacing.three - 4 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actionCount: { fontSize: 15, lineHeight: 20, fontWeight: 600 },
  caption: { paddingHorizontal: Spacing.three, paddingTop: Spacing.two, paddingBottom: Spacing.three + 2, gap: 3 },
  likesLine: { fontSize: 14, lineHeight: 18, fontWeight: 700 },
  cardTitle: { fontSize: 18, lineHeight: 23, fontWeight: 800, letterSpacing: -0.3 },
  cardWhy: { fontSize: 15, lineHeight: 21 },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  place: { flexShrink: 1, fontSize: 13, lineHeight: 17, fontWeight: 500 },
});
