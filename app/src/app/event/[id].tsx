import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useRef, useState } from 'react';
import { Image } from 'expo-image';
import { ActivityIndicator, Alert, Animated, Linking, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar-stack';
import { priceDetailOf } from '@/components/event-card';
import { EventArtwork } from '@/components/event-artwork';
import { FacilityHoursCard } from '@/components/facility-hours';
import { LikeButton } from '@/components/like-button';
import { SaveButton } from '@/components/save-button';
import { isRichTextTruncated, RichText } from '@/components/rich-text';
import { SmoothHeight } from '@/components/smooth-height';
import { ThemedText } from '@/components/themed-text';
import { WholeWordLines } from '@/components/whole-word-lines';
import { Brand, Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { categoryName, t } from '@/i18n';
import { addToCalendar } from '@/lib/add-to-calendar';
import { enableNotifications, getNotifyState, pushAvailable } from '@/lib/notifications';
import { eventDetails, eventStory, eventText, getAttendees, getEvent, logPromotion, promotionFor, type Attendee, type EventItem } from '@/lib/api';
import { asOfNextDate, formatEventDates, formatEventWhen, formatShortDate, formatTime, hiddenDateCount } from '@/lib/dates';
import { ticketInfo } from '@/lib/expect';
import { useLikes } from '@/lib/likes';
import { useSaved } from '@/lib/saved';
import { shareEvent } from '@/lib/share';

const HERO_HEIGHT = 340;
// The photo frame follows the photo's shape within these bounds, so little of it is cropped.
const HERO_MIN = 240;
const HERO_MAX = 520;
// The sheet below overlaps the photo by its corner radius.
const SHEET_OVERLAP = Radius.xl + 6;
const DESCRIPTION_PREVIEW = 280;

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { statuses, setStatus, version } = useSaved();
  const [expanded, setExpanded] = useState(false);
  // The When tile shows a few dates; tapping it lists them all.
  const [allDates, setAllDates] = useState(false);
  const { liked, toggleLike } = useLikes();
  const { width } = useWindowDimensions();
  const [aspect, setAspect] = useState<number | null>(null);
  const [viewing, setViewing] = useState(false);
  // Tap the photo to see all of it; double-tap to like it, with a red heart that pops (as in the feed).
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pop] = useState(() => new Animated.Value(0));
  const onHeroPress = () => {
    if (!tapTimer.current) {
      tapTimer.current = setTimeout(() => {
        tapTimer.current = null;
        if (data?.event?.image_url) setViewing(true);
      }, 280);
      return;
    }
    clearTimeout(tapTimer.current);
    tapTimer.current = null;
    if (!liked.has(id)) toggleLike(id);
    pop.setValue(0);
    Animated.sequence([
      Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 12 }),
      Animated.timing(pop, { toValue: 0, delay: 350, duration: 200, useNativeDriver: true }),
    ]).start();
  };
  // Refetch after an RSVP so counts and the attendee list stay in sync.
  const { data, loading, error } = useAsync(
    async () => {
      const [event, attendees, promotionId] = await Promise.all([getEvent(id), getAttendees(id, 8).catch(() => []), promotionFor(id)]);
      // A promoted event: opening it counts as a tap in the organizer's report.
      if (promotionId) logPromotion(promotionId, 'tap');
      return { event, attendees, promotionId };
    },
    [id, version],
  );
  const event = data?.event;
  const rsvp = statuses.get(id) ?? null;

  const markGoing = async (e: EventItem) => {
    if (!(await setStatus(e.id, 'going'))) return;
    // Offer a reminder too, unless notifications are already on (or can't work in this build).
    const notify = await getNotifyState();
    const offerReminder = pushAvailable && !notify.enabled;
    Alert.alert(t('event.goingAlertTitle'), offerReminder ? t('event.goingAlertMsgRemind') : t('event.goingAlertMsg'), [
      { text: t('event.notNow'), style: 'cancel' },
      { text: t('event.addToCalendar'), onPress: () => addToCalendar(e) },
      ...(offerReminder ? [{ text: t('event.remindMe'), onPress: () => void enableNotifications() }] : []),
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
  // Only a real host: the calendar or feed an event came from lists it, it doesn't host it.
  const host = event.organizer?.name ?? event.organizer_name ?? null;
  const text = eventText(event);
  // Held back while the import's typo check has open questions (see ingest/src/enrich.ts).
  const description = event.text_flags?.length ? null : text.description;
  const story = eventStory(event);
  const details = eventDetails(event);
  const tickets = ticketInfo(event);
  // Only real events take RSVPs; city notices, holidays and alerts can still be liked and saved.
  const attendable = event.kind === 'event';
  // An event on several dates lists them all, on a full-width When tile.
  const series = (event.sessions?.length ?? 0) > 1;
  // Only web links: a listing can't make the app open another app or a scheme.
  const webUrl = event.url && /^https?:\/\//i.test(event.url) ? event.url : null;
  const heroHeight = event.image_url && aspect ? Math.min(HERO_MAX, Math.max(HERO_MIN, width / aspect + SHEET_OVERLAP)) : HERO_HEIGHT;

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 + insets.bottom }} showsVerticalScrollIndicator={false}>
        <Pressable onPress={onHeroPress} accessibilityHint={t('a11y.doubleTapLike')}>
          <EventArtwork event={event} style={{ height: heroHeight }} iconSize={84} onAspect={setAspect}>
            <LinearGradient colors={['rgba(0,0,0,0.45)', 'transparent']} style={styles.heroShade} />
            <Animated.View pointerEvents="none" style={[styles.heartPop, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
              <SymbolView name="heart.fill" tintColor={Brand.like} size={104} />
            </Animated.View>
          </EventArtwork>
        </Pressable>

        <View style={[styles.sheet, { backgroundColor: theme.background }]}>
          <View style={styles.tags}>
            {event.category ? (
              <View style={[styles.tag, { backgroundColor: theme.tintSoft }]}>
                <ThemedText style={[styles.tagText, { color: theme.tint }]}>{categoryName(event.category)}</ThemedText>
              </View>
            ) : null}
            {cancelled ? (
              <View style={[styles.tag, { backgroundColor: theme.alertHigh }]}>
                <ThemedText style={[styles.tagText, { color: theme.danger }]}>{t('event.cancelledBy')}</ThemedText>
              </View>
            ) : null}
          </View>

          <ThemedText style={styles.title}>{text.title}</ThemedText>
          {!cancelled && attendable ? <WhoIsGoing event={event} attendees={data?.attendees ?? []} /> : null}

          {/* When / What / Where / Why */}
          <View style={styles.tiles}>
            <Tile
              label={t('event.when')}
              icon="calendar"
              title={formatEventDates(event)}
              detail={formatEventWhen(event, allDates)}
              colors={{ bg: Brand.teal, fg: Brand.onBrand }}
              onPress={hiddenDateCount(event) ? () => setAllDates((v) => !v) : undefined}
              // Holidays are already in the phone's calendar.
              onAction={!cancelled && event.kind !== 'observance' ? () => addToCalendar(event) : undefined}
              actionLabel={t('event.addToCalendar')}
              actionIcon="plus"
              wide={series}
            />
            <Tile
              label={t('event.what')}
              icon="sparkles"
              title={categoryName(event.category) || t('event.what')}
              detail={tickets ? undefined : (priceDetailOf(event) ?? undefined)}
              colors={{ bg: Brand.amber, fg: Brand.ink }}
            />
            {/* Whether it's free and whether a ticket or registration is needed, as the listing says. */}
            {tickets ? (
              <Tile
                label={t('tickets.label')}
                icon="ticket.fill"
                title={tickets.title}
                detail={tickets.detail ?? undefined}
                colors={{ bg: theme.featured, fg: theme.text }}
                onPress={event.ticket_url && !cancelled && !event.sold_out ? () => WebBrowser.openBrowserAsync(event.ticket_url!) : undefined}
                actionIcon="arrow.up.right"
              />
            ) : null}
            {address ? (
              <Tile
                label={t('event.where')}
                icon="mappin.and.ellipse"
                title={place ?? address}
                detail={place && place !== address ? address : undefined}
                colors={{ bg: theme.tintSoft, fg: theme.text }}
                onPress={() => openMaps(event)}
                actionIcon="arrow.triangle.turn.up.right.diamond.fill"
                wide={series ? !!tickets : !tickets}
              />
            ) : null}
          </View>

          {/* Opening hours of the city building it's at, for that day (closures included); hidden for evening meetings and shows. */}
          {event.venue?.hours ? (
            <FacilityHoursCard hours={event.venue.hours} day={asOfNextDate(event).starts_at} allDay={asOfNextDate(event).all_day} />
          ) : null}

          {/* Holidays: a quick spin on the day, before the fun fact. */}
          {event.kind === 'observance' && story.why ? (
            <View style={[styles.spin, { backgroundColor: theme.tintSoft }]}>
              <View style={[styles.factBadge, { backgroundColor: theme.tint }]}>
                <SymbolView name="sparkles" tintColor={theme.onTint} size={16} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText style={[styles.factLabel, { color: theme.tint }]}>{t('event.spin')}</ThemedText>
                <ThemedText style={styles.spinText}>{story.why}</ThemedText>
              </View>
            </View>
          ) : null}

          {story.funFact ? (
            <View style={[styles.fact, { backgroundColor: theme.surface, borderColor: Brand.amber }]}>
              <View style={[styles.factBadge, { backgroundColor: Brand.amber }]}>
                <SymbolView name="lightbulb.fill" tintColor={Brand.ink} size={16} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText style={[styles.factLabel, { color: theme.tint }]}>{t('event.didYouKnow')}</ThemedText>
                <ThemedText style={styles.factText}>{story.funFact}</ThemedText>
              </View>
            </View>
          ) : null}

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
              {event.organizer?.instagram ? (
                <Pressable
                  onPress={() => Linking.openURL(`https://www.instagram.com/${event.organizer!.instagram}/`)}
                  accessibilityLabel={t('event.followOrganizer', { name: host })}
                  hitSlop={6}
                  style={({ pressed }) => [styles.hostBtn, { borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
                  <SymbolView name="camera" tintColor={theme.text} size={15} />
                </Pressable>
              ) : null}
              {event.organizer?.website ? (
                <Pressable
                  onPress={() => Linking.openURL(event.organizer!.website!)}
                  accessibilityLabel={t('event.organizerSite')}
                  hitSlop={6}
                  style={({ pressed }) => [styles.hostBtn, { borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
                  <SymbolView name="globe" tintColor={theme.text} size={15} />
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {description ? (
            <View style={styles.about}>
              <ThemedText style={styles.sectionTitle}>{t('event.about')}</ThemedText>
              {/* Paragraphs, bullets and bold as the venue wrote them; the opening until "Read more". */}
              <RichText text={description} style={styles.description} maxChars={expanded ? undefined : DESCRIPTION_PREVIEW} />
              {isRichTextTruncated(description, DESCRIPTION_PREVIEW) ? (
                <Pressable onPress={() => setExpanded((v) => !v)} hitSlop={8}>
                  <ThemedText style={[styles.more, { color: theme.tint }]}>{expanded ? t('event.showLess') : t('event.readMore')}</ThemedText>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {/* When tickets go on sale (while that's still ahead), from the venue's own page. */}
          {saleLines(event).length && !cancelled ? (
            <View style={[styles.saleBox, { backgroundColor: theme.tintSoft }]}>
              <SymbolView name="calendar.badge.clock" tintColor={theme.tint} size={18} />
              <View style={{ flex: 1, gap: 2 }}>
                {saleLines(event).map((line, i) => (
                  <ThemedText key={line} style={i === 0 ? styles.saleMain : styles.saleSub}>{line}</ThemedText>
                ))}
              </View>
            </View>
          ) : null}

          {event.ticket_url && !cancelled && event.sold_out ? (
            <View style={[styles.tickets, { backgroundColor: theme.backgroundElement }]}>
              <SymbolView name="ticket" tintColor={theme.textSecondary} size={18} />
              <ThemedText style={[styles.ticketsText, { color: theme.textSecondary }]}>{t('event.soldOut')}</ThemedText>
            </View>
          ) : event.ticket_url && !cancelled ? (
            <Pressable
              onPress={() => {
                if (data?.promotionId) logPromotion(data.promotionId, 'ticket');
                WebBrowser.openBrowserAsync(event.ticket_url!);
              }}
              style={({ pressed }) => [styles.tickets, { opacity: pressed ? 0.85 : 1 }]}>
              <SymbolView name="ticket.fill" tintColor={Brand.ink} size={18} />
              <ThemedText style={styles.ticketsText}>{/regist/i.test(event.price_text ?? '') ? t('event.register') : t('event.getTickets')}</ThemedText>
              <SymbolView name="arrow.up.right" tintColor={Brand.ink} size={13} />
            </Pressable>
          ) : null}

          {/* From the event's own website (ingest/src/web-details.ts): hours and what's worth knowing. */}
          {details.hours || details.tips.length ? (
            <View style={[styles.goodToKnow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <ThemedText style={styles.goodToKnowTitle}>{t('event.goodToKnow')}</ThemedText>
              {details.hours ? (
                <View style={styles.goodToKnowRow}>
                  <SymbolView name="clock" tintColor={theme.tint} size={15} />
                  <ThemedText style={styles.goodToKnowText}>{details.hours}</ThemedText>
                </View>
              ) : null}
              {details.tips.map((tip) => (
                <View key={tip} style={styles.goodToKnowRow}>
                  <SymbolView name="checkmark.circle" tintColor={theme.tint} size={15} />
                  <ThemedText style={styles.goodToKnowText}>{tip}</ThemedText>
                </View>
              ))}
            </View>
          ) : null}

          {details.app && !cancelled ? (
            <Pressable
              onPress={() => Linking.openURL(details.app!.url).catch(() => {})}
              accessibilityRole="link"
              style={({ pressed }) => [styles.linkRow, { borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
              <SymbolView name="iphone" tintColor={theme.text} size={17} />
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText style={styles.linkText}>{t('event.getApp', { name: details.app.name })}</ThemedText>
                <ThemedText style={styles.linkSub} themeColor="textSecondary">
                  {details.app.note}
                </ThemedText>
              </View>
              <SymbolView name="arrow.down.circle" tintColor={theme.textTertiary} size={17} />
            </Pressable>
          ) : null}

          {webUrl && webUrl !== event.ticket_url ? (
            <Pressable
              onPress={() => Linking.openURL(webUrl).catch(() => {})}
              style={[styles.linkRow, { borderColor: theme.border }]}>
              <SymbolView name="link" tintColor={theme.text} size={17} />
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText style={styles.linkText}>{t('event.moreInfo')}</ThemedText>
                {webUrl ? (
                  <ThemedText style={styles.linkSub} themeColor="textSecondary" numberOfLines={1}>
                    {siteName(webUrl)}
                  </ThemedText>
                ) : null}
              </View>
              <SymbolView name="arrow.up.right" tintColor={theme.textTertiary} size={13} />
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      {/* The whole photo: tap anywhere or the X to close. */}
      {event.image_url ? (
        <Modal visible={viewing} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setViewing(false)}>
          <Pressable style={styles.viewer} onPress={() => setViewing(false)} accessibilityLabel={t('a11y.closePhoto')}>
            <Image source={event.image_url} style={StyleSheet.absoluteFill} contentFit="contain" />
          </Pressable>
          <Pressable
            onPress={() => setViewing(false)}
            hitSlop={10}
            accessibilityLabel={t('a11y.closePhoto')}
            style={[styles.viewerClose, { top: insets.top + 8 }]}>
            <SymbolView name="xmark" tintColor="#fff" size={17} />
          </Pressable>
        </Modal>
      ) : null}

      {/* Floating top buttons */}
      <View style={[styles.topBar, { top: insets.top + 6 }]}>
        <FloatingButton icon="chevron.backward" onPress={() => router.back()} />
        <FloatingButton icon="square.and.arrow.up" onPress={() => shareEvent(event)} />
      </View>

      {/* Sticky action bar */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + Spacing.two, backgroundColor: theme.surface, borderTopColor: theme.border }]}>
        <View style={styles.barLike}>
          <LikeButton eventId={event.id} count={event.likes} size={28} />
        </View>
        {!cancelled ? <SaveButton eventId={event.id} variant="plain" size={48} /> : null}
        {!cancelled && attendable ? (
          <>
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

/** "Tickets go on sale Wed, Nov 4 · 9:00 AM", the member presale and the online line, for dates still ahead. */
function saleLines(e: EventItem): string[] {
  const now = Date.now();
  // Always the date ("Wed, Nov 4"), not just the weekday.
  const at = (iso: string) =>
    e.sale_time_known ? `${formatShortDate(iso)} · ${formatTime(iso)}` : formatShortDate(iso);
  const lines: string[] = [];
  if (e.on_sale_at && Date.parse(e.on_sale_at) > now) lines.push(t('event.onSale', { when: at(e.on_sale_at) }));
  if (e.presale_at && Date.parse(e.presale_at) > now) lines.push(t('event.presale', { when: at(e.presale_at) }));
  if (e.sale_queue_at && Date.parse(e.sale_queue_at) > now) lines.push(t('event.queue', { when: at(e.sale_queue_at) }));
  return lines;
}

/** "mibrightlights.com" from a link, so people see where it goes. */
function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function openMaps(e: EventItem) {
  const q = e.venue?.lat && e.venue?.lng ? `${e.venue.lat},${e.venue.lng}` : (e.venue?.address ?? e.location_text ?? '');
  Linking.openURL(`https://maps.apple.com/?q=${encodeURIComponent(q)}`).catch(() => {});
}

/**
 * Who's going, right under the title: faces first, then the count and a line that matches the crowd.
 * No names here (the list has them), so it reads the same whoever is looking.
 */
function WhoIsGoing({ event, attendees }: { event: EventItem; attendees: Attendee[] }) {
  const theme = useTheme();
  const { going, interested } = event;
  const justMe = going === 1 && attendees.length === 1 && attendees[0].is_me;

  let headline: string;
  let line: string;
  let onPress: (() => void) | undefined;
  if (going === 0 && interested === 0) {
    headline = t('event.goingNobody');
    line = t('event.goingNobodySub');
  } else if (going === 0) {
    headline = t('event.interestedHeadline', { count: interested });
    line = t('event.goingThinking');
  } else if (justMe) {
    headline = t('event.goingJustYou');
    line = t('event.goingJustYouSub');
    onPress = () => shareEvent(event);
  } else {
    headline = [t('event.goingCount', { count: going }), interested > 0 ? t('event.interestedShort', { count: interested }) : null].filter(Boolean).join(' · ');
    line = going < 5 ? t('event.vibeSmall') : going < 20 ? t('event.vibeCrew') : t('event.vibeBig');
    onPress = () => router.push({ pathname: '/attendees/[id]', params: { id: event.id } });
  }
  const shown = attendees.slice(0, 4);
  const more = Math.max(0, going - shown.length);
  const hot = going >= 20;

  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.going, { opacity: pressed ? 0.7 : 1 }]}>
      {shown.length ? (
        <View style={styles.faces}>
          {shown.map((a, i) => (
            <View key={a.person ?? `${a.name}-${i}`} style={{ marginStart: i === 0 ? 0 : -12, zIndex: 10 - i }}>
              <LinearGradient colors={[Brand.amber, Brand.like]} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={styles.faceRing}>
                <View style={[styles.faceGap, { backgroundColor: theme.background }]}>
                  <Avatar person={a} size={32} />
                </View>
              </LinearGradient>
            </View>
          ))}
          {more > 0 ? (
            <View style={[styles.faceMore, { backgroundColor: theme.tint, borderColor: theme.background }]}>
              <ThemedText style={[styles.faceMoreText, { color: theme.onTint }]}>{`+${more > 99 ? 99 : more}`}</ThemedText>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={[styles.faceEmpty, { backgroundColor: theme.tintSoft }]}>
          <SymbolView name={going === 0 ? 'hand.wave.fill' : 'person.2.fill'} tintColor={theme.tint} size={18} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <ThemedText style={styles.goingHead} numberOfLines={1}>
          {headline}
        </ThemedText>
        <View style={styles.goingLineRow}>
          {hot ? <SymbolView name="flame.fill" tintColor={Brand.amber} size={12} /> : null}
          <ThemedText style={styles.goingLine} themeColor="textSecondary" numberOfLines={1}>
            {line}
          </ThemedText>
        </View>
      </View>
      {onPress ? (
        <View style={[styles.goingPill, { backgroundColor: theme.tintSoft }]}>
          {justMe ? <SymbolView name="square.and.arrow.up" tintColor={theme.tint} size={12} /> : null}
          <ThemedText style={[styles.goingPillText, { color: theme.tint }]}>{justMe ? t('event.share') : t('event.seeWho')}</ThemedText>
        </View>
      ) : null}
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

/**
 * A colorful square in the When / What / Where / Why grid. Tappable tiles show a small action badge.
 * With onAction, only the badge does the action (onPress, if any, is the tile's own tap).
 */
function Tile({
  label,
  icon,
  title,
  detail,
  colors,
  onPress,
  onAction,
  actionLabel,
  actionIcon,
  wide,
}: {
  label: string;
  icon: SFSymbol;
  title: string;
  detail?: string;
  colors: { bg: string; fg: string };
  onPress?: () => void;
  onAction?: () => void;
  actionLabel?: string;
  actionIcon?: SFSymbol;
  wide?: boolean;
}) {
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, wide && styles.tileWide, { backgroundColor: colors.bg, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
      <View style={styles.tileTop}>
        <SymbolView name={icon} tintColor={colors.fg} size={15} />
        <ThemedText style={[styles.tileLabel, { color: colors.fg }]}>{label}</ThemedText>
        {onAction && actionIcon ? (
          <Pressable
            onPress={onAction}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            style={({ pressed }) => [styles.tileAction, styles.tileActionBig, { opacity: pressed ? 0.6 : 1 }]}>
            <SymbolView name={actionIcon} tintColor={colors.fg} size={16} />
          </Pressable>
        ) : onPress && actionIcon ? (
          <View style={styles.tileAction}>
            <SymbolView name={actionIcon} tintColor={colors.fg} size={13} />
          </View>
        ) : null}
      </View>
      {wide ? (
        <ThemedText style={[styles.tileTitle, { color: colors.fg }]}>{title}</ThemedText>
      ) : (
        // Half-width tiles are narrow: break only between words ("Saturday," / "December 5").
        <WholeWordLines text={title} maxLines={3} lineChars={13} style={[styles.tileTitle, { color: colors.fg }]} />
      )}
      {detail ? (
        // Opening the full list of dates grows the tile smoothly instead of snapping open.
        <SmoothHeight>
          <ThemedText style={[styles.tileDetail, { color: colors.fg }]}>{detail}</ThemedText>
        </SmoothHeight>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  heroShade: { position: 'absolute', top: 0, left: 0, right: 0, height: 120 },
  sheet: {
    marginTop: -SHEET_OVERLAP,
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
  spin: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.lg, padding: 14 },
  spinText: { fontSize: 16, lineHeight: 22, fontWeight: 600 },
  going: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + 4, marginTop: -2 },
  faces: { flexDirection: 'row', alignItems: 'center' },
  faceRing: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  faceGap: { width: 35, height: 35, borderRadius: 17.5, alignItems: 'center', justifyContent: 'center' },
  faceMore: { minWidth: 38, height: 38, borderRadius: 19, borderWidth: 2, marginStart: -12, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  faceMoreText: { fontSize: 13, lineHeight: 16, fontWeight: 800 },
  faceEmpty: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  goingHead: { fontSize: 15, lineHeight: 20, fontWeight: 700 },
  goingLineRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  goingLine: { fontSize: 13, lineHeight: 18 },
  goingPill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 7 },
  goingPillText: { fontSize: 13, lineHeight: 16, fontWeight: 700 },
  hostBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two + 2 },
  // When + What share a row (dates and category names are short words). Where and Why go full width,
  // so long venue words ("Administrative") and sentences never have to break.
  tile: { width: '45%', flexGrow: 1, minHeight: 112, borderRadius: Radius.xl, padding: Spacing.three, gap: 6 },
  tileWide: { width: '100%', minHeight: 0 },
  tileTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tileLabel: { flex: 1, fontSize: 12, lineHeight: 16, fontWeight: 800, letterSpacing: 0.8, textTransform: 'uppercase', opacity: 0.85 },
  tileAction: { width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' },
  tileActionBig: { width: 32, height: 32, borderRadius: 16 },
  tileTitle: { fontSize: 16, lineHeight: 21, fontWeight: 800, letterSpacing: -0.2 },
  saleBox: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.lg, padding: Spacing.three },
  saleMain: { fontSize: 15, lineHeight: 20, fontWeight: 700 },
  saleSub: { fontSize: 13, lineHeight: 18, fontWeight: 500 },
  tileDetail: { fontSize: 13, lineHeight: 18, fontWeight: 500, opacity: 0.85 },
  fact: { flexDirection: 'row', gap: Spacing.three, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: Radius.xl, padding: Spacing.three },
  factBadge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-8deg' }] },
  factLabel: { fontSize: 13, lineHeight: 17, fontWeight: 800, letterSpacing: 0.3 },
  factText: { fontSize: 15, lineHeight: 22, fontWeight: 500 },
  about: { gap: Spacing.two },
  sectionTitle: { fontSize: 20, lineHeight: 26, fontWeight: 800, letterSpacing: -0.3 },
  description: { fontSize: 16, lineHeight: 24 },
  more: { fontSize: 15, fontWeight: 700 },
  tickets: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two, backgroundColor: Brand.amber, borderRadius: Radius.lg, padding: Spacing.three },
  ticketsText: { color: Brand.ink, fontSize: 16, fontWeight: 800 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three },
  linkText: { flex: 1, fontSize: 15, fontWeight: 600 },
  linkSub: { fontSize: 13, lineHeight: 18 },
  goodToKnow: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.two },
  goodToKnowTitle: { fontSize: 15, fontWeight: 700 },
  goodToKnowRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  goodToKnowText: { flex: 1, fontSize: 15, lineHeight: 21 },
  viewer: { flex: 1, backgroundColor: '#000' },
  viewerClose: { position: 'absolute', end: Spacing.three, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  topBar: { position: 'absolute', start: Spacing.three, end: Spacing.three, flexDirection: 'row', justifyContent: 'space-between' },
  barLike: { minWidth: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  heartPop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  floating: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four - 4,
    paddingTop: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  cta: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two, paddingVertical: 14, paddingHorizontal: Spacing.four - 4, borderRadius: Radius.pill },
  ctaText: { fontSize: 16, fontWeight: 800 },
});
