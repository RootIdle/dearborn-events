/**
 * Event cards for v2 (Main.dc.html, Trending.dc.html): poster, date tile, live card, #1 hero, ranked card,
 * list row and trending row. A photo when the event has one, otherwise its poster color. Text on a poster color
 * is always ink.
 */
import { Image } from 'expo-image';
import type { SFSymbol } from 'expo-symbols';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Text } from '@/components/themed-text';
import { AvatarStack, Pill, RankBadge } from '@/components/ui';
import { CATEGORY_ICON, posterColor, Radius, Spacing } from '@/constants/theme';
import { LikeButton } from '@/components/like-button';
import { useLikes } from '@/lib/likes';
import { shareEvent } from '@/lib/share';
import { getLang, t } from '@/i18n';
import { eventFacts, eventText, type EventItem } from '@/lib/api';
import { photoOf } from '@/lib/photo';
import { asOfNextDate, compactWhen, dateBadge, isHappeningNow, runLine, timeRange, whenLine } from '@/lib/dates';
import { useTheme } from '@/lib/theme';

const SHORT_PRICE = 24;

/** The price as a short tag ("Free", "$15"), or null when it's long or unknown. */
export function priceOf(e: Pick<EventItem, 'price_text' | 'is_free'> & { sold_out?: boolean; status?: EventItem['status'] }) {
  if (e.status === 'cancelled') return t('event.cancelled');
  if (e.sold_out) return t('event.soldOut');
  if (e.is_free || e.price_text?.trim().toLowerCase() === 'free') return t('common.free');
  const p = e.price_text?.trim();
  return p && p.length <= SHORT_PRICE ? p : null;
}

/** The full pricing line for the event page, however long. */
export function priceDetailOf(e: Pick<EventItem, 'price_text' | 'is_free'> & { sold_out?: boolean; status?: EventItem['status'] }) {
  if (e.status === 'cancelled') return t('event.cancelledBy');
  if (e.sold_out) return t('event.soldOut');
  const p = e.price_text?.trim();
  return p && p.toLowerCase() !== 'free' && p.length > SHORT_PRICE ? p : priceOf(e);
}

export function openEvent(id: string) {
  router.push({ pathname: '/event/[id]', params: { id } });
}

/** Friends going to an event (from the social layer). Never invented: empty until real RSVPs exist. */
export type FriendsGoing = { people: { name: string; avatar_url?: string | null }[]; count: number };

export function friendsLine(f: FriendsGoing): string {
  if (!f.count) return '';
  if (f.people[0] && f.count > 1) return t('ev.nameAndMore', { name: f.people[0].name, count: f.count - 1 });
  if (f.people[0]) return f.people[0].name;
  return t('ev.friendsGoing', { count: f.count });
}

/** The event's photo (its own, or its category's stock photo: lib/photo.ts). Children sit on top (badges, titles). */
export function Poster({ event, style, children, rounded = true, iconSize }: { event: EventItem; style?: StyleProp<ViewStyle>; children?: ReactNode; rounded?: boolean; iconSize?: number }) {
  const icon = (CATEGORY_ICON[event.category?.slug ?? ''] ?? 'calendar') as SFSymbol;
  const flat = StyleSheet.flatten(style) ?? {};
  const h = typeof flat.height === 'number' ? flat.height : typeof flat.minHeight === 'number' ? flat.minHeight : 120;
  const size = iconSize ?? Math.round(Math.min(64, Math.max(20, h * 0.36)));
  return (
    <View style={[{ backgroundColor: posterColor(event), overflow: 'hidden' }, rounded && { borderRadius: Radius.card }, style]}>
      {photoOf(event) ? (
        <Image source={photoOf(event)} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
      ) : (
        <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden>
          <View style={styles.artBig}>
            <SymbolView name={icon} tintColor="rgba(11,16,32,0.10)" size={size * 3} />
          </View>
          <View style={[styles.artIcon, children ? { justifyContent: 'flex-start', alignItems: 'flex-end', padding: 14 } : null]}>
            <SymbolView name={icon} tintColor="rgba(11,16,32,0.55)" size={children ? Math.min(size, 40) : size} />
          </View>
        </View>
      )}
      {children}
    </View>
  );
}

/** Heart (with how many) and share, for cards and rows. */
export function EventActions({ event, onImage = false, vertical = false }: { event: EventItem; onImage?: boolean; vertical?: boolean }) {
  const p = useTheme();
  return (
    <View style={{ flexDirection: vertical ? 'column' : 'row', alignItems: 'center', gap: vertical ? 2 : 14 }}>
      <LikeButton eventId={event.id} count={event.likes ?? 0} onImage={onImage} size={vertical ? 18 : 20} />
      <Pressable onPress={() => shareEvent(event)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('a11y.share')} style={{ minHeight: 32, minWidth: 32, alignItems: 'center', justifyContent: 'center' }}>
        <SymbolView name="square.and.arrow.up" tintColor={onImage ? '#FFFFFF' : p.muted} size={vertical ? 16 : 18} />
      </Pressable>
    </View>
  );
}

/** Live = on right now in a real time window (all-day listings and multi-day runs aren't "live"; same rule as Home). */
function isLiveNow(s: { starts_at: string; ends_at: string | null; all_day?: boolean }): boolean {
  if (s.all_day || !s.ends_at) return false;
  return Date.parse(s.ends_at) - Date.parse(s.starts_at) < 2 * 86_400_000 && isHappeningNow(s);
}

/** A VoiceOver action on a card (the card itself is one element, so its buttons are offered as actions). */
export type CardAction = { name: string; label: string; run: () => void };

export function withActions(actions: CardAction[]) {
  return {
    accessibilityActions: actions.map((a) => ({ name: a.name, label: a.label })),
    onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => actions.find((a) => a.name === e.nativeEvent.actionName)?.run(),
  };
}

/** Like and Share, the actions every event card offers. */
function cardActions(event: EventItem, toggleLike: (id: string) => void) {
  return withActions([
    { name: 'like', label: t('a11y.like'), run: () => toggleLike(event.id) },
    { name: 'share', label: t('a11y.share'), run: () => shareEvent(event) },
  ]);
}

/** "NOV / 17" on the event's color. Date TBA shows its usual season. */
export function DateTile({ event, size = 56 }: { event: EventItem; size?: number }) {
  const p = useTheme();
  const tba = event.date_status === 'tba' || !event.starts_at;
  const next = tba ? null : asOfNextDate(event);
  // Running now (a long exhibit): today's date, not the day it opened.
  const b = next ? dateBadge(isHappeningNow(next) ? new Date() : next.starts_at) : null;
  const season = event.typical_season ? t(`seasonShort.${event.typical_season}` as never) : '';
  return (
    <View
      style={{ width: size, minHeight: size + 4, paddingVertical: 4, borderRadius: 14, backgroundColor: posterColor(event), alignItems: 'center', justifyContent: 'center', gap: 1 }}
      accessibilityElementsHidden>
      <Text variant="eyebrow" style={{ color: p.ink, letterSpacing: 0.4, fontSize: 11 }} maxFontSizeMultiplier={1.3} numberOfLines={1}>
        {tba ? season.toUpperCase() : b!.month}
      </Text>
      <Text variant="headline" style={{ color: p.ink, fontSize: tba ? 15 : 22, lineHeight: tba ? 18 : 24 }} maxFontSizeMultiplier={1.3}>
        {tba ? 'TBA' : b!.day}
      </Text>
    </View>
  );
}

/** One line of where and how much: "Camp Dearborn · Free". */
function metaLine(e: EventItem, withTime = false): string {
  const f = eventFacts(e);
  const n = asOfNextDate(e);
  const time = withTime && e.date_status !== 'tba' && n.starts_at && !n.all_day ? timeRange(n.starts_at, n.ends_at) : null;
  return [time, f.venue, priceOf(e)].filter(Boolean).join(' · ');
}

/** "Now · until 9 PM" for something on, "7 PM" (or "Tomorrow · 9 AM") for something about to start. */
function liveWhen(e: EventItem): string {
  if (isHappeningNow(e)) return e.ends_at && !e.all_day ? `${t('home.now')} · ${t('dates.until', { time: timeRange(e.ends_at) })}` : t('home.now');
  if (e.all_day) return e.hours_text ?? t('dates.allDay');
  const w = compactWhen(e.starts_at);
  return w.day === t('dates.today') ? w.time : `${w.day} · ${w.time}`;
}

/** Live right now: compact horizontal card. */
export function LiveCard({ event }: { event: EventItem }) {
  const p = useTheme();
  const { title } = eventText(event);
  const f = eventFacts(event);
  return (
    <Pressable
      onPress={() => openEvent(event.id)}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${t('pills.live')}`}
      style={({ pressed }) => [styles.live, { backgroundColor: p.card, borderColor: p.line, opacity: pressed ? 0.85 : 1 }]}>
      <Poster event={event} style={{ width: 44, height: 44, borderRadius: 12 }} rounded={false} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="smallStrong" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="caption" color="muted" numberOfLines={1}>
          {[liveWhen(event), f.venue].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </Pressable>
  );
}

/** #1 trending: the big card. */
export function HeroCard({ event, rank = 1, friends, badge, compact = false }: { event: EventItem; rank?: number; friends?: FriendsGoing; badge?: string; compact?: boolean }) {
  const p = useTheme();
  const likes = useLikes();
  const { title } = eventText(event);
  const f = eventFacts(event);
  const when = runLine(event) ?? whenLine(event);
  return (
    <Pressable
      onPress={() => openEvent(event.id)}
      accessibilityRole="button"
      accessibilityLabel={`${badge ?? t('home.rankBadge', { rank })}. ${title}. ${when}`}
      {...cardActions(event, likes.toggleLike)}
      style={({ pressed }) => [styles.hero, { backgroundColor: p.card, borderColor: p.line, transform: [{ scale: pressed ? 0.99 : 1 }] }]}>
      <Poster event={event} style={[styles.heroPoster, compact && { height: undefined, minHeight: 210 }]} rounded={false}>
        <View style={{ padding: Spacing.three }}>
          <RankBadge rank={rank} label={badge ?? t('home.rankBadge', { rank })} />
        </View>
        <View style={[styles.heroText, !!photoOf(event) && { backgroundColor: 'rgba(11,16,32,0.62)' }]}>
          <Text variant="eyebrow" style={{ color: photoOf(event) ? '#FFFFFF' : p.ink }} numberOfLines={1}>
            {when.toUpperCase()}
          </Text>
          <Text variant="title" style={{ color: photoOf(event) ? '#FFFFFF' : p.ink, fontSize: compact ? 25 : 32, lineHeight: compact ? 29 : 34 }} numberOfLines={3}>
            {title}
          </Text>
        </View>
      </Poster>
      <View style={[styles.heroFoot, compact && { paddingVertical: 8 }]}>
        <View style={styles.rowBetween}>
          <Text variant="small" color="muted" numberOfLines={1} style={{ flex: 1 }}>
            {[f.venue, compact && friends?.count ? null : event.category ? t(`categories.${event.category.slug}` as never) : null].filter(Boolean).join(' · ')}
            {compact && friends?.count ? <Text variant="smallStrong" style={{ color: p.teal }}>{` · ${t('ev.friendsGoing', { count: friends.count })}`}</Text> : null}
          </Text>
          {priceOf(event) ? (
            <Text variant="smallStrong" numberOfLines={1}>
              {priceOf(event)}
            </Text>
          ) : null}
          <EventActions event={event} />
        </View>
        {friends?.count && !compact ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
            <AvatarStack people={friends.people} extra={Math.max(0, friends.count - friends.people.length)} />
            <Text variant="small" color="soft" style={{ flex: 1 }} numberOfLines={2}>
              {friendsLine(friends)}
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** #2, #3: smaller ranked cards in a row. */
export function RankCard({ event, rank, friends, width = 200 }: { event: EventItem; rank: number; friends?: FriendsGoing; width?: number }) {
  const p = useTheme();
  const { title } = eventText(event);
  return (
    <Pressable
      onPress={() => openEvent(event.id)}
      accessibilityRole="button"
      accessibilityLabel={`#${rank}. ${title}. ${whenLine(event)}`}
      style={({ pressed }) => [styles.rankCard, { width, backgroundColor: p.card, borderColor: p.line, opacity: pressed ? 0.9 : 1 }]}>
      <Poster event={event} style={{ height: 120 }} rounded={false}>
        <View style={{ padding: 12 }}>
          <RankBadge rank={rank} />
        </View>
      </Poster>
      <View style={{ padding: 12, gap: 3 }}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="caption" color="muted" numberOfLines={1}>
          {[whenLine(event).split(' · ')[0], eventFacts(event).venue].filter(Boolean).join(' · ')}
        </Text>
        {friends?.count ? (
          <Text variant="caption" style={{ color: p.teal, fontWeight: 600 }} numberOfLines={1}>
            {t('ev.friendsGoing', { count: friends.count })}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Trending #2 onward on Home: a compact card (photo, rank or Sponsored, title, when). `full`: a full-width row. */
export function TrendCard({ event, label, friends, full = false }: { event: EventItem; label: string; friends?: FriendsGoing; full?: boolean }) {
  const p = useTheme();
  const { title } = eventText(event);
  return (
    <Pressable
      onPress={() => openEvent(event.id)}
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${title}. ${whenLine(event)}`}
      style={({ pressed }) => [styles.live, full ? { width: '100%' } : { width: 260, flex: 1 }, { paddingVertical: 10, backgroundColor: p.card, borderColor: p.line, opacity: pressed ? 0.85 : 1 }]}>
      <Poster event={event} style={{ width: full ? 56 : 46, height: full ? 56 : 46, borderRadius: 12 }} rounded={false} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="eyebrow" color="accentText" numberOfLines={1}>
          {label}
        </Text>
        <Text variant="smallStrong" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="caption" color={friends?.count ? 'teal' : 'muted'} numberOfLines={1}>
          {friends?.count ? t('ev.friendsGoing', { count: friends.count }) : [whenLine(event).split(' · ')[0], eventFacts(event).venue].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </Pressable>
  );
}

/** A list row: the event's photo, its date above the title, then time · place · price. */
export function EventRow({ event, right, actions }: { event: EventItem; right?: ReactNode; actions?: CardAction[] }) {
  const p = useTheme();
  const likes = useLikes();
  const { title } = eventText(event);
  const live = event.date_status !== 'tba' && !!event.starts_at && isLiveNow(asOfNextDate(event));
  return (
    <Pressable
      onPress={() => openEvent(event.id)}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${whenLine(event)}`}
      {...(actions ? withActions(actions) : right === undefined ? cardActions(event, likes.toggleLike) : {})}
      style={({ pressed }) => [styles.row, { backgroundColor: p.card, borderColor: p.line, opacity: pressed ? 0.85 : 1 }]}>
      <Poster event={event} style={{ width: 64, height: 64, borderRadius: 14 }} rounded={false} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="eyebrow" color="accentText" numberOfLines={1}>
          {(event.date_status === 'tba' ? t('pills.dateTba') : whenLine(asOfNextDate(event)).split(' · ')[0]).toLocaleUpperCase()}
        </Text>
        <Text variant="bodyStrong" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="caption" color="muted" numberOfLines={1}>
          {event.date_status === 'tba' ? eventFacts(event).venue : metaLine(event, true)}
        </Text>
        {live || event.status === 'cancelled' ? <Pill kind={event.status === 'cancelled' ? 'cancelled' : 'live'} /> : null}
      </View>
      {right === undefined ? <EventActions event={event} vertical /> : right}
    </Pressable>
  );
}

/** Trending list row: rank with its movement, poster tile, title, date and place, friends, and a Going toggle. */
export function TrendRow({ event, rank, prevRank, friends, right }: { event: EventItem; rank: number; prevRank: number | null; friends?: FriendsGoing; right?: ReactNode }) {
  const p = useTheme();
  const { title } = eventText(event);
  const move = prevRank == null ? 'new' : prevRank > rank ? 'up' : prevRank < rank ? 'down' : 'same';
  const moveLabel =
    move === 'new' ? t('trending.new') : move === 'up' ? t('trending.up', { count: prevRank! - rank }) : move === 'down' ? t('trending.down', { count: rank - prevRank! }) : t('trending.same');
  const moveColor = move === 'up' ? p.teal : move === 'down' ? p.pink : move === 'new' ? p.accentText : p.nav;
  return (
    <Pressable
      onPress={() => openEvent(event.id)}
      accessibilityRole="button"
      accessibilityLabel={`#${rank}, ${moveLabel}. ${title}. ${whenLine(event)}`}
      style={({ pressed }) => [styles.trendRow, { borderColor: p.line, opacity: pressed ? 0.85 : 1 }]}>
      <View style={{ width: 34, alignItems: 'center', gap: 2 }}>
        <Text variant="headline" maxFontSizeMultiplier={1.2}>
          {rank}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
          {move === 'up' || move === 'down' ? (
            <SymbolView name={move === 'up' ? 'arrowtriangle.up.fill' : 'arrowtriangle.down.fill'} tintColor={moveColor} size={8} />
          ) : null}
          <Text variant="caption" style={{ color: moveColor, fontSize: 11 }} maxFontSizeMultiplier={1.3} numberOfLines={1}>
            {move === 'new' ? t('trending.new') : move === 'same' ? '·' : String(Math.abs((prevRank ?? rank) - rank))}
          </Text>
        </View>
      </View>
      <Poster event={event} style={{ width: 52, height: 52, borderRadius: 14 }} rounded={false} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="caption" color="muted" numberOfLines={1}>
          {[whenLine(event).split(' · ')[0], eventFacts(event).venue].filter(Boolean).join(' · ')}
        </Text>
        {friends?.count ? (
          <Text variant="caption" style={{ color: p.teal, fontWeight: 600 }}>
            {t('ev.friendsGoing', { count: friends.count })}
          </Text>
        ) : null}
      </View>
      {right ?? null}
    </Pressable>
  );
}

/** Arabic is showing English event text: a small "EN" tag says so. */
export function EnTag({ show }: { show: boolean }) {
  return show && getLang() === 'ar' ? <Pill kind="en" /> : null;
}

const styles = StyleSheet.create({
  artBig: { position: 'absolute', end: -24, bottom: -30, transform: [{ rotate: '-12deg' }] },
  artIcon: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, alignItems: 'center', justifyContent: 'center' },
  live: { width: 240, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, borderWidth: 1 },
  hero: { borderRadius: Radius.xl, borderWidth: 1, overflow: 'hidden' },
  heroPoster: { height: 236, justifyContent: 'space-between' },
  heroText: { padding: Spacing.three, paddingTop: Spacing.two, gap: 6 },
  heroFoot: { padding: Spacing.three, gap: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three },
  rankCard: { borderRadius: Radius.card, borderWidth: 1, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, borderRadius: Radius.card, borderWidth: 1 },
  trendRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1 },
});
