import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { EventArtwork } from '@/components/event-artwork';
import { SaveButton } from '@/components/save-button';
import { ThemedText } from '@/components/themed-text';
import { Brand, CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { eventText, type EventItem } from '@/lib/api';
import { dateBadge, formatCardWhen, isHappeningNow } from '@/lib/dates';

function placeOf(e: EventItem) {
  return e.venue?.name ?? e.location_text?.split(',')[0] ?? null;
}

/** Longest price that fits a pill or a card line. Longer pricing is a sentence; it shows in full on the event page. */
export const SHORT_PRICE = 24;

/** A short price for pills, cards and the event bar ("Free", "$28–$42", "Sold out"); null when there's only a sentence. */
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

/** Tall card for horizontal rails (Eventbrite-style). */
export function EventCardLarge({ event, width = 280 }: { event: EventItem; width?: number }) {
  const theme = useTheme();
  const badge = dateBadge(event.starts_at);
  const live = isHappeningNow(event);
  const price = priceOf(event);

  return (
    <Pressable onPress={() => router.push({ pathname: '/event/[id]', params: { id: event.id } })} style={({ pressed }) => [{ width, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
        <View style={[styles.largeCard, CardShadow, { backgroundColor: theme.surface }]}>
          <EventArtwork event={event} style={styles.largeArt}>
            <View style={styles.dateBadge}>
              <ThemedText style={styles.badgeMonth}>{badge.month}</ThemedText>
              <ThemedText style={styles.badgeDay}>{badge.day}</ThemedText>
            </View>
            <View style={styles.saveOverlay}>
              <SaveButton eventId={event.id} />
            </View>
            {live ? (
              <View style={[styles.livePill, { backgroundColor: theme.accent }]}>
                <View style={styles.liveDot} />
                <ThemedText style={styles.liveText}>{t('cards.liveNow')}</ThemedText>
              </View>
            ) : null}
          </EventArtwork>
          <View style={styles.largeBody}>
            <ThemedText style={[styles.when, { color: theme.tint }]} numberOfLines={1}>
              {formatCardWhen(event)}
            </ThemedText>
            <ThemedText style={styles.largeTitle} numberOfLines={3}>
              {eventText(event).title}
            </ThemedText>
            {placeOf(event) ? (
              <ThemedText style={styles.place} themeColor="textSecondary" numberOfLines={2}>
                {placeOf(event)}
              </ThemedText>
            ) : null}
            <MetaRow price={price} going={event.going} interested={event.interested} source={event.source?.slug} />
          </View>
        </View>
      </Pressable>
  );
}

/** Row card for vertical lists. */
export function EventCardCompact({ event }: { event: EventItem }) {
  const theme = useTheme();
  const price = priceOf(event);

  return (
    <Pressable onPress={() => router.push({ pathname: '/event/[id]', params: { id: event.id } })}
        style={({ pressed }) => [styles.compact, { backgroundColor: pressed ? theme.backgroundElement : theme.surface }]}>
        <EventArtwork event={event} style={styles.compactArt} iconSize={26} />
        <View style={styles.compactBody}>
          <ThemedText style={[styles.when, { color: theme.tint }]} numberOfLines={1}>
            {formatCardWhen(event)}
          </ThemedText>
          <ThemedText style={styles.compactTitle} numberOfLines={4}>
            {eventText(event).title}
          </ThemedText>
          {placeOf(event) ? (
            <ThemedText style={styles.place} themeColor="textSecondary" numberOfLines={2}>
              {placeOf(event)}
            </ThemedText>
          ) : null}
          <MetaRow price={price} going={event.going} interested={event.interested} source={event.source?.slug} />
        </View>
        <SaveButton eventId={event.id} variant="plain" size={32} />
      </Pressable>
  );
}

function MetaRow({
  price,
  going,
  interested,
  source,
}: {
  price: string | null;
  going: number;
  interested: number;
  source?: string;
}) {
  const theme = useTheme();
  // Lead with the strongest signal: people going beats people interested.
  const social = going > 0 ? t('cards.going', { count: going }) : interested > 0 ? t('cards.interested', { count: interested }) : null;
  if (!price && !social && source !== 'instagram') return null;
  return (
    <View style={styles.meta}>
      {price ? (
        <View style={[styles.pricePill, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText style={styles.metaText}>{price}</ThemedText>
        </View>
      ) : null}
      {social ? (
        <View style={styles.metaItem}>
          <SymbolView name={going > 0 ? 'person.2.fill' : 'heart.fill'} tintColor={going > 0 ? theme.tint : theme.textSecondary} size={12} />
          <ThemedText style={[styles.metaText, going > 0 && { color: theme.tint }]} themeColor="textSecondary">
            {social}
          </ThemedText>
        </View>
      ) : null}
      {source === 'instagram' ? (
        <View style={styles.metaItem}>
          <SymbolView name="camera" tintColor={theme.textSecondary} size={12} />
          <ThemedText style={styles.metaText} themeColor="textSecondary">
            {t('cards.localPick')}
          </ThemedText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  largeCard: { borderRadius: Radius.xl },
  largeArt: { height: 168, borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl },
  largeBody: { padding: Spacing.three, gap: 3 },
  largeTitle: { fontSize: 17, lineHeight: 22, fontWeight: 700, letterSpacing: -0.2 },
  when: { fontSize: 13, lineHeight: 18, fontWeight: 700 },
  place: { fontSize: 14, lineHeight: 19, fontWeight: 500 },
  dateBadge: {
    position: 'absolute',
    top: Spacing.two + 2,
    start: Spacing.two + 2,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: Radius.md,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignItems: 'center',
    minWidth: 46,
  },
  badgeMonth: { fontSize: 11, lineHeight: 13, fontWeight: 600, color: Brand.teal, letterSpacing: 0.6 },
  badgeDay: { fontSize: 20, lineHeight: 23, fontWeight: 600, color: Brand.ink },
  saveOverlay: { position: 'absolute', top: Spacing.two + 2, end: Spacing.two + 2 },
  livePill: {
    position: 'absolute',
    bottom: Spacing.two + 2,
    start: Spacing.two + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Brand.ink },
  liveText: { fontSize: 11, lineHeight: 14, fontWeight: 600, color: Brand.ink, letterSpacing: 0.6 },
  compact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.two + 2,
    borderRadius: Radius.lg,
  },
  compactArt: { width: 84, height: 84, borderRadius: Radius.md },
  compactBody: { flex: 1, gap: 2 },
  compactTitle: { fontSize: 16, lineHeight: 21, fontWeight: 700, letterSpacing: -0.2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + 2, marginTop: 4, flexWrap: 'wrap' },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 12, lineHeight: 16, fontWeight: 600 },
  pricePill: { borderRadius: Radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
});
