import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EventArtwork } from '@/components/event-artwork';
import { ThemedText } from '@/components/themed-text';
import { Brand, CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { eventText, logPromotion, type Promoted } from '@/lib/api';
import { formatCardWhen } from '@/lib/dates';

/** The Featured card on Discover: an organizer's event, promoted (exploredearborn.com/promote). Events only. */
export function FeaturedCard({ promoted }: { promoted: Promoted }) {
  const theme = useTheme();
  const { event, promotionId } = promoted;

  useEffect(() => {
    logPromotion(promotionId, 'impression');
  }, [promotionId]);

  const openEvent = () => {
    logPromotion(promotionId, 'tap');
    router.push({ pathname: '/event/[id]', params: { id: event.id } });
  };
  const place = event.venue?.name ?? event.location_text?.split(',')[0] ?? null;

  return (
    <View style={[styles.card, CardShadow, { backgroundColor: theme.surface }]}>
      <Pressable onPress={openEvent}>
        <EventArtwork event={event} style={styles.hero} iconSize={64}>
          <LinearGradient colors={['rgba(0,0,0,0.05)', 'rgba(18,35,43,0.78)']} style={StyleSheet.absoluteFill} />
          <View style={styles.badge}>
            <SymbolView name="star.fill" tintColor={Brand.ink} size={11} />
            <ThemedText style={styles.badgeText}>{t('featured.label')}</ThemedText>
          </View>
          <View style={styles.heroText}>
            <ThemedText style={styles.when}>{formatCardWhen(event)}</ThemedText>
            <ThemedText style={styles.title} numberOfLines={3}>
              {eventText(event).title}
            </ThemedText>
            {place ? (
              <ThemedText style={styles.place} numberOfLines={2}>
                {place}
              </ThemedText>
            ) : null}
          </View>
        </EventArtwork>
      </Pressable>

      <View style={styles.actions}>
        <Action label={t('featured.seeEvent')} icon="arrow.forward" primary onPress={openEvent} />
        {event.ticket_url ? (
          <Action
            label={t('event.getTickets')}
            icon="ticket.fill"
            onPress={() => {
              logPromotion(promotionId, 'ticket');
              WebBrowser.openBrowserAsync(event.ticket_url!);
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

function Action({ label, icon, onPress, primary }: { label: string; icon: SFSymbol; onPress: () => void; primary?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.action, { backgroundColor: primary ? theme.tint : theme.backgroundElement, opacity: pressed ? 0.75 : 1 }]}>
      <SymbolView name={icon} tintColor={primary ? theme.onTint : theme.text} size={13} />
      <ThemedText style={[styles.actionText, { color: primary ? theme.onTint : theme.text }]}>{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.xl, overflow: 'hidden' },
  hero: { height: 220, justifyContent: 'space-between', padding: Spacing.three },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Brand.amber,
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: { color: Brand.ink, fontSize: 11, lineHeight: 14, fontWeight: 800, letterSpacing: 0.8 },
  heroText: { gap: 2 },
  when: { color: Brand.amber, fontSize: 14, lineHeight: 18, fontWeight: 700 },
  title: { color: '#fff', fontSize: 24, lineHeight: 29, fontWeight: 800, letterSpacing: -0.4 },
  place: { color: 'rgba(255,255,255,0.88)', fontSize: 14, lineHeight: 19, fontWeight: 500 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, padding: Spacing.three },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 14, borderRadius: Radius.pill },
  actionText: { fontSize: 14, fontWeight: 700 },
});
