import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvatarStack } from '@/components/avatar-stack';
import { priceOf } from '@/components/event-card';
import { EventArtwork } from '@/components/event-artwork';
import { SaveButton } from '@/components/save-button';
import { ThemedText } from '@/components/themed-text';
import { Brand, CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { categoryName, t } from '@/i18n';
import { addToCalendar } from '@/lib/add-to-calendar';
import { eventText, getAttendees, getEvent, type Attendee, type EventItem } from '@/lib/api';
import { formatEventWhen, formatLongDate } from '@/lib/dates';
import { useSaved } from '@/lib/saved';
import { shareEvent } from '@/lib/share';

const HERO_HEIGHT = 340;

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { statuses, setStatus, version } = useSaved();
  const [expanded, setExpanded] = useState(false);
  // Refetch after an RSVP so counts and the attendee list stay in sync.
  const { data, loading, error } = useAsync(
    async () => {
      const [event, attendees] = await Promise.all([getEvent(id), getAttendees(id, 8).catch(() => [])]);
      return { event, attendees };
    },
    [id, version],
  );
  const event = data?.event;
  const rsvp = statuses.get(id) ?? null;

  const markGoing = async (e: EventItem) => {
    if (!(await setStatus(e.id, 'going'))) return;
    Alert.alert(t('event.goingAlertTitle'), t('event.goingAlertMsg'), [
      { text: t('event.notNow'), style: 'cancel' },
      { text: t('event.addToCalendar'), onPress: () => addToCalendar(e) },
    ]);
  };

  const manageGoing = (e: EventItem) =>
    Alert.alert(t('event.youreGoing'), undefined, [
      { text: t('event.addToCalendar'), onPress: () => addToCalendar(e) },
      { text: t('event.changeInterested'), onPress: () => setStatus(e.id, 'interested') },
      { text: t('event.notGoing'), style: 'destructive', onPress: () => setStatus(e.id, null) },
      { text: t('common.cancel'), style: 'cancel' },
    ]);

  if (!event) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <FloatingButton icon="chevron.backward" onPress={() => router.back()} style={{ position: 'absolute', top: insets.top + 8, start: 16 }} />
        {loading ? (
          <ActivityIndicator />
        ) : (
          <ThemedText themeColor="textSecondary">{error ? error.message : t('event.notListed')}</ThemedText>
        )}
      </View>
    );
  }

  const cancelled = event.status === 'cancelled';
  const address = event.venue?.address ?? event.location_text;
  const place = event.venue?.name ?? event.location_text?.split(',')[0];
  const host = event.organizer_name ?? (event.source?.slug === 'instagram' ? null : event.source?.name) ?? null;
  const price = priceOf(event);
  const text = eventText(event);

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 + insets.bottom }} showsVerticalScrollIndicator={false}>
        <EventArtwork event={event} style={{ height: HERO_HEIGHT }} iconSize={84}>
          <LinearGradient colors={['rgba(0,0,0,0.45)', 'transparent']} style={styles.heroShade} />
        </EventArtwork>

        <View style={[styles.sheet, { backgroundColor: theme.background }]}>
          <View style={styles.tags}>
            {event.category ? (
              <View style={[styles.tag, { backgroundColor: theme.tintSoft }]}>
                <ThemedText style={[styles.tagText, { color: theme.tint }]}>{categoryName(event.category)}</ThemedText>
              </View>
            ) : null}
            {cancelled ? (
              <View style={[styles.tag, { backgroundColor: theme.alertHigh }]}>
                <ThemedText style={[styles.tagText, { color: theme.danger }]}>{t('event.cancelled')}</ThemedText>
              </View>
            ) : null}
          </View>

          <ThemedText style={styles.title}>{text.title}</ThemedText>

          {host ? (
            <View style={styles.host}>
              <View style={[styles.hostAvatar, { backgroundColor: theme.backgroundElement }]}>
                <ThemedText style={styles.hostInitial}>{host.charAt(0)}</ThemedText>
              </View>
              <View style={{ flex: 1 }}>
                <ThemedText style={styles.hostLabel} themeColor="textSecondary">
                  {t('event.hostedBy')}
                </ThemedText>
                <ThemedText style={styles.hostName}>{host}</ThemedText>
              </View>
            </View>
          ) : null}

          {!cancelled ? <WhoIsGoing event={event} attendees={data?.attendees ?? []} /> : null}

          <View style={[styles.infoCard, CardShadow, { backgroundColor: theme.surface }]}>
            <InfoRow
              icon="calendar"
              title={formatLongDate(event.starts_at)}
              detail={formatEventWhen(event)}
              actionLabel={!cancelled ? t('event.addToCalendar') : undefined}
              onAction={() => addToCalendar(event)}
            />
            {address ? (
              <>
                <View style={[styles.divider, { backgroundColor: theme.border }]} />
                <InfoRow
                  icon="mappin.and.ellipse"
                  title={place ?? address}
                  detail={place && place !== address ? address : undefined}
                  actionLabel={t('event.getDirections')}
                  onAction={() => openMaps(event)}
                />
              </>
            ) : null}
            {price ? (
              <>
                <View style={[styles.divider, { backgroundColor: theme.border }]} />
                <InfoRow icon="ticket" title={price} detail={event.is_free ? t('event.noTicket') : t('event.checkTickets')} />
              </>
            ) : null}
          </View>

          {text.description ? (
            <View style={styles.about}>
              <ThemedText style={styles.sectionTitle}>{t('event.about')}</ThemedText>
              <ThemedText style={styles.description} numberOfLines={expanded ? undefined : 6}>
                {text.description}
              </ThemedText>
              {text.description.length > 280 ? (
                <Pressable onPress={() => setExpanded((v) => !v)} hitSlop={8}>
                  <ThemedText style={[styles.more, { color: theme.tint }]}>{expanded ? t('event.showLess') : t('event.readMore')}</ThemedText>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {event.source_post_url || event.url ? (
            <Pressable
              onPress={() => Linking.openURL((event.source_post_url ?? event.url)!)}
              style={[styles.linkRow, { borderColor: theme.border }]}>
              <SymbolView name={event.source_post_url ? 'camera' : 'link'} tintColor={theme.text} size={17} />
              <ThemedText style={styles.linkText}>{event.source_post_url ? t('event.viewInstagram') : t('event.moreInfo')}</ThemedText>
              <SymbolView name="arrow.up.right" tintColor={theme.textTertiary} size={13} />
            </Pressable>
          ) : null}

          <ThemedText style={styles.source} themeColor="textTertiary">
            {event.source?.slug === 'instagram'
              ? t('event.sourceInstagram')
              : t('event.sourceCity')}
          </ThemedText>
        </View>
      </ScrollView>

      {/* Floating top buttons */}
      <View style={[styles.topBar, { top: insets.top + 6 }]}>
        <FloatingButton icon="chevron.backward" onPress={() => router.back()} />
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          <FloatingButton icon="square.and.arrow.up" onPress={() => shareEvent(event)} />
        </View>
      </View>

      {/* Sticky action bar */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + Spacing.two, backgroundColor: theme.surface, borderTopColor: theme.border }]}>
        <View style={{ flex: 1 }}>
          <ThemedText style={styles.barPrice}>{cancelled ? t('event.cancelled') : (price ?? t('event.freeToCheck'))}</ThemedText>
          <ThemedText style={styles.barWhen} themeColor="textSecondary" numberOfLines={1}>
            {formatLongDate(event.starts_at)}
          </ThemedText>
        </View>
        {!cancelled ? (
          <>
            <SaveButton eventId={event.id} variant="plain" size={48} />
            <Pressable
              onPress={() => (rsvp === 'going' ? manageGoing(event) : markGoing(event))}
              style={({ pressed }) => [
                styles.cta,
                rsvp === 'going'
                  ? { backgroundColor: theme.tintSoft, borderColor: theme.tint, borderWidth: 1.5 }
                  : { backgroundColor: theme.tint },
                { opacity: pressed ? 0.85 : 1 },
              ]}>
              <SymbolView name={rsvp === 'going' ? 'checkmark.circle.fill' : 'hand.raised.fill'} tintColor={rsvp === 'going' ? theme.tint : theme.onTint} size={17} />
              <ThemedText style={[styles.ctaText, { color: rsvp === 'going' ? theme.tint : theme.onTint }]}>
                {rsvp === 'going' ? t('event.going') : t('event.imGoing')}
              </ThemedText>
            </Pressable>
          </>
        ) : null}
      </View>
    </View>
  );
}

function openMaps(e: EventItem) {
  const q = e.venue?.lat && e.venue?.lng ? `${e.venue.lat},${e.venue.lng}` : (e.venue?.address ?? e.location_text ?? '');
  Linking.openURL(`https://maps.apple.com/?q=${encodeURIComponent(q)}`).catch(() => {});
}

function WhoIsGoing({ event, attendees }: { event: EventItem; attendees: Attendee[] }) {
  const theme = useTheme();
  const { going, interested } = event;

  if (going === 0 && interested === 0) {
    return (
      <View style={[styles.social, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <SymbolView name="hand.wave.fill" tintColor={theme.tint} size={18} />
        <ThemedText style={styles.socialText} themeColor="textSecondary">
          {t('event.beFirst')}
        </ThemedText>
      </View>
    );
  }

  const named = attendees.slice(0, 2).map((a) => (a.is_me ? t('event.you') : a.name));
  const headline = going === 0 ? t('event.interestedHeadline', { count: interested }) : t('event.goingHeadline', { count: going });
  const sub = [
    going > 0 && named.length ? t('event.including', { names: named.join(t('event.and')) }) : null,
    going > 0 && interested > 0 ? t('event.interestedShort', { count: interested }) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      disabled={going === 0}
      onPress={() => router.push({ pathname: '/attendees/[id]', params: { id: event.id } })}
      style={({ pressed }) => [styles.social, { backgroundColor: pressed ? theme.backgroundElement : theme.surface, borderColor: theme.border }]}>
      {attendees.length ? <AvatarStack people={attendees} size={32} /> : <SymbolView name="person.2.fill" tintColor={theme.tint} size={18} />}
      <View style={{ flex: 1 }}>
        <ThemedText style={styles.socialText} numberOfLines={2}>
          {headline}
        </ThemedText>
        {sub ? (
          <ThemedText style={styles.socialSub} themeColor="textSecondary" numberOfLines={1}>
            {sub}
          </ThemedText>
        ) : null}
      </View>
      {going > 0 ? <SymbolView name="chevron.forward" tintColor={theme.textTertiary} size={12} /> : null}
    </Pressable>
  );
}

function FloatingButton({ icon, onPress, style }: { icon: SFSymbol; onPress: () => void; style?: object }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} style={({ pressed }) => [styles.floating, style, { transform: [{ scale: pressed ? 0.92 : 1 }] }]}>
      <SymbolView name={icon} tintColor={Brand.ink} size={17} />
    </Pressable>
  );
}

function InfoRow({
  icon,
  title,
  detail,
  actionLabel,
  onAction,
}: {
  icon: SFSymbol;
  title: string;
  detail?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.infoRow}>
      <View style={[styles.infoIcon, { backgroundColor: theme.tintSoft }]}>
        <SymbolView name={icon} tintColor={theme.tint} size={19} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText style={styles.infoTitle}>{title}</ThemedText>
        {detail ? (
          <ThemedText style={styles.infoDetail} themeColor="textSecondary">
            {detail}
          </ThemedText>
        ) : null}
        {actionLabel && onAction ? (
          <Pressable onPress={onAction} hitSlop={8} style={{ alignSelf: 'flex-start', marginTop: 4 }}>
            <ThemedText style={[styles.infoAction, { color: theme.tint }]}>{actionLabel}</ThemedText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  heroShade: { position: 'absolute', top: 0, left: 0, right: 0, height: 120 },
  sheet: {
    marginTop: -Radius.xl - 6,
    borderTopLeftRadius: Radius.xl + 6,
    borderTopRightRadius: Radius.xl + 6,
    padding: Spacing.four - 4,
    gap: Spacing.three + 2,
  },
  tags: { flexDirection: 'row', gap: Spacing.two },
  tag: { borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  tagText: { fontSize: 12, lineHeight: 16, fontWeight: 800, letterSpacing: 0.3 },
  title: { fontSize: 29, lineHeight: 35, fontWeight: 800, letterSpacing: -0.7 },
  host: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  hostAvatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  hostInitial: { fontSize: 18, fontWeight: 800 },
  hostLabel: { fontSize: 13, fontWeight: 500 },
  hostName: { fontSize: 16, fontWeight: 700 },
  social: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderWidth: 1, borderRadius: Radius.lg, padding: 12 },
  socialText: { fontSize: 15, lineHeight: 20, fontWeight: 600 },
  socialSub: { fontSize: 13, lineHeight: 18 },
  infoCard: { borderRadius: Radius.xl, padding: Spacing.three },
  infoRow: { flexDirection: 'row', gap: Spacing.three, paddingVertical: Spacing.two },
  infoIcon: { width: 42, height: 42, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  infoTitle: { fontSize: 16, lineHeight: 21, fontWeight: 700 },
  infoDetail: { fontSize: 14, lineHeight: 19 },
  infoAction: { fontSize: 14, fontWeight: 700 },
  divider: { height: StyleSheet.hairlineWidth, marginStart: 58, marginVertical: Spacing.one },
  about: { gap: Spacing.two },
  sectionTitle: { fontSize: 20, lineHeight: 26, fontWeight: 800, letterSpacing: -0.3 },
  description: { fontSize: 16, lineHeight: 24 },
  more: { fontSize: 15, fontWeight: 700 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three },
  linkText: { flex: 1, fontSize: 15, fontWeight: 600 },
  source: { fontSize: 12, lineHeight: 17 },
  topBar: { position: 'absolute', start: Spacing.three, end: Spacing.three, flexDirection: 'row', justifyContent: 'space-between' },
  floating: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four - 4,
    paddingTop: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  barPrice: { fontSize: 17, fontWeight: 800 },
  barWhen: { fontSize: 13, fontWeight: 500 },
  cta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: 14, paddingHorizontal: Spacing.four - 4, borderRadius: Radius.pill },
  ctaText: { fontSize: 16, fontWeight: 800 },
});
