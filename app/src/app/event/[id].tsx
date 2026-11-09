import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useRef, useState } from 'react';
import { Image } from 'expo-image';
import { ActivityIndicator, Alert, Animated, Linking, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar-stack';
import { priceDetailOf, priceOf } from '@/components/event-card';
import { EventArtwork } from '@/components/event-artwork';
import { LikeButton } from '@/components/like-button';
import { SaveButton } from '@/components/save-button';
import { isRichTextTruncated, RichText } from '@/components/rich-text';
import { SmoothHeight } from '@/components/smooth-height';
import { ThemedText } from '@/components/themed-text';
import { VenueMap } from '@/components/venue-map';
import { Brand, Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { categoryName, t } from '@/i18n';
import { addToCalendar } from '@/lib/add-to-calendar';
import { enableNotifications, getNotifyState, pushAvailable } from '@/lib/notifications';
import { eventDetails, eventStory, eventText, getAttendees, getEvent, getRelated, logPromotion, sendGoingEmail, promotionFor, type Attendee, type EventItem } from '@/lib/api';
import { asOfNextDate, formatCardWhen, formatEventDates, formatEventWhen, formatMonth, formatShortDate, formatTime, upcomingDates } from '@/lib/dates';
import { expectations, ticketInfo } from '@/lib/expect';
import { useAuth } from '@/lib/auth';
import { useLikes } from '@/lib/likes';
import { useSaved } from '@/lib/saved';
import { shareEvent } from '@/lib/share';

const HERO_HEIGHT = 260;
// The photo frame follows the photo's shape within these bounds, so little of it is cropped.
const HERO_MIN = 200;
const HERO_MAX = 520;
const BAR_HEIGHT = 50;
const DESCRIPTION_PREVIEW = 280;

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { statuses, setStatus, version } = useSaved();
  const [expanded, setExpanded] = useState(false);
  // Events on several dates stay folded until someone asks to see them.
  const [allDates, setAllDates] = useState(false);
  const { liked, toggleLike } = useLikes();
  const { user, profile } = useAuth();
  const { width } = useWindowDimensions();
  const [aspect, setAspect] = useState<number | null>(null);
  const [viewing, setViewing] = useState(false);
  // The event's name moves into the top bar once it has scrolled away.
  const [scrollY] = useState(() => new Animated.Value(0));
  const [titleBottom, setTitleBottom] = useState(0);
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
    if (!user) {
      router.push('/sign-in');
      return;
    }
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
  const { data: related } = useAsync(() => (event?.kind === 'event' ? getRelated(event) : Promise.resolve([])), [event?.id]);
  const rsvp = statuses.get(id) ?? null;

  const markGoing = async (e: EventItem) => {
    // Going lists show usernames; accounts from before them pick one first.
    if (user && !profile?.username) {
      Alert.alert(t('username.neededTitle'), t('username.neededMsg'), [
        { text: t('event.notNow'), style: 'cancel' },
        { text: t('username.choose'), onPress: () => router.push('/edit-profile') },
      ]);
      return;
    }
    if (!(await setStatus(e.id, 'going'))) return;
    sendGoingEmail(e.id);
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
        <BarButton icon="chevron.backward" onPress={() => router.back()} style={{ position: 'absolute', top: insets.top + 8, start: 16 }} />
        {loading ? (
          <ActivityIndicator />
        ) : (
          <ThemedText themeColor="textSecondary">{error ? error.message : t('event.notListed')}</ThemedText>
        )}
      </View>
    );
  }

  const cancelled = event.status === 'cancelled';
  // A listing that hasn't named its place yet ("TBD") shows no place at all.
  const rawAddress = event.venue?.address ?? event.location_text;
  const address = rawAddress && !/^tbd\b/i.test(rawAddress) ? rawAddress : null;
  const place = address ? (event.venue?.name ?? event.location_text?.split(',')[0]) : undefined;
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
  // Only web links: a listing can't make the app open another app or a scheme.
  const webUrl = event.url && /^https?:\/\//i.test(event.url) ? event.url : null;
  const heroHeight = event.image_url && aspect ? Math.min(HERO_MAX, Math.max(HERO_MIN, width / aspect)) : HERO_HEIGHT;
  const dates = upcomingDates(event);
  const whenLine = dates.length ? '' : formatEventWhen(event);
  const whenText = dates.length ? formatEventDates(event) : whenLine.includes('\n') ? null : `${formatEventDates(event)} · ${whenLine}`;
  const canTicket = !!event.ticket_url && !cancelled && !event.sold_out;
  const openTickets = () => {
    if (data?.promotionId) logPromotion(data.promotionId, 'ticket');
    WebBrowser.openBrowserAsync(event.ticket_url!);
  };
  const ticketLabel = /regist/i.test(event.price_text ?? '') ? t('event.register') : t('event.getTickets');
  // Short facts from the listing itself; nothing here is assumed.
  const facts: { icon: SFSymbol; text: string }[] = [
    ...(event.category ? [{ icon: 'sparkles' as SFSymbol, text: categoryName(event.category) }] : []),
    ...(tickets ? [{ icon: 'ticket' as SFSymbol, text: [tickets.title, tickets.detail].filter(Boolean).join(' · ') }] : priceDetailOf(event) ? [{ icon: 'ticket' as SFSymbol, text: priceDetailOf(event)! }] : []),
    ...expectations(event).map((text) => ({ icon: 'checkmark.circle' as SFSymbol, text })),
    ...(details.hours ? [{ icon: 'clock' as SFSymbol, text: details.hours }] : []),
    ...details.tips.map((text) => ({ icon: 'checkmark.circle' as SFSymbol, text })),
  ];
  const organizerLinks = !!(event.organizer?.website || event.organizer?.instagram);
  // Each section is a light panel on the darker page, so the scroll has a rhythm.
  const panel = { backgroundColor: theme.surface };
  const barBottom = insets.bottom + Spacing.two;

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Animated.ScrollView
        style={{ marginTop: insets.top + BAR_HEIGHT }}
        contentContainerStyle={{ paddingBottom: 110 + insets.bottom }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}>
        <Pressable onPress={onHeroPress} accessibilityHint={t('a11y.doubleTapLike')}>
          <EventArtwork event={event} style={{ height: heroHeight }} iconSize={84} onAspect={setAspect}>
            <Animated.View pointerEvents="none" style={[styles.heartPop, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
              <SymbolView name="heart.fill" tintColor={Brand.like} size={104} />
            </Animated.View>
          </EventArtwork>
        </Pressable>

        <View style={styles.body}>
          {cancelled ? (
            <View style={[styles.tag, { backgroundColor: theme.alertHigh }]}>
              <ThemedText style={[styles.tagText, { color: theme.danger }]}>{t('event.cancelledBy')}</ThemedText>
            </View>
          ) : null}

          <View style={[styles.section, panel]}>
          <View style={styles.heading}>
            <ThemedText style={styles.title} onLayout={(e) => setTitleBottom(heroHeight + Spacing.two + 2 + Spacing.three + 4 + e.nativeEvent.layout.height)}>{text.title}</ThemedText>
            {place ?? address ? (
              <ThemedText style={styles.subline} themeColor="textSecondary">
                {place ?? address}
              </ThemedText>
            ) : null}
            <View style={styles.whenRow}>
              <View style={{ flex: 1 }}>
                {whenText ? (
                  <ThemedText style={styles.subline} themeColor="textSecondary">
                    {whenText}
                  </ThemedText>
                ) : (
                  <>
                    <ThemedText style={styles.subline} themeColor="textSecondary">
                      {formatEventDates(event)}
                    </ThemedText>
                    <ThemedText style={styles.sublineSmall} themeColor="textSecondary">
                      {whenLine}
                    </ThemedText>
                  </>
                )}
              </View>
              {/* Holidays are already in the phone's calendar. */}
              {!cancelled && event.kind !== 'observance' ? (
                <Pressable
                  onPress={() => addToCalendar(event)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('event.addToCalendar')}
                  style={({ pressed }) => [styles.calendarBtn, { backgroundColor: theme.tintSoft, opacity: pressed ? 0.7 : 1 }]}>
                  <SymbolView name="calendar.badge.plus" tintColor={theme.tint} size={18} />
                </Pressable>
              ) : null}
            </View>
          </View>

          {dates.length ? (
            <View>
              <Pressable
                onPress={() => setAllDates((v) => !v)}
                accessibilityRole="button"
                accessibilityState={{ expanded: allDates }}
                style={({ pressed }) => [styles.datesToggle, { backgroundColor: theme.tintSoft, opacity: pressed ? 0.75 : 1 }]}>
                <SymbolView name="calendar" tintColor={theme.tint} size={16} />
                <ThemedText style={[styles.datesToggleText, { color: theme.tint }]}>
                  {allDates ? t('event.hideDates') : t('event.viewDates', { count: dates.length })}
                </ThemedText>
                <SymbolView name={allDates ? 'chevron.up' : 'chevron.down'} tintColor={theme.tint} size={12} />
              </Pressable>
              <SmoothHeight>{allDates ? <DateList dates={dates} /> : null}</SmoothHeight>
            </View>
          ) : null}

          {!cancelled && attendable ? <WhoIsGoing event={event} attendees={data?.attendees ?? []} /> : null}

          {host ? (
            <>
              <View style={[styles.hairline, { backgroundColor: theme.border }]} />
              <View style={styles.host}>
                <View style={[styles.hostAvatar, { backgroundColor: theme.tint }]}>
                  <ThemedText style={[styles.hostInitial, { color: theme.onTint }]}>{host.charAt(0)}</ThemedText>
                </View>
                <ThemedText style={styles.hostBy}>
                  {t('event.by')} <ThemedText style={styles.hostName}>{host}</ThemedText>
                </ThemedText>
              </View>
            </>
          ) : null}
          </View>

          {description ? (
            <>
              <View style={[styles.section, panel]}>
                <ThemedText style={styles.sectionTitle}>{t('event.overview')}</ThemedText>
                {/* Paragraphs, bullets and bold as the venue wrote them; the opening until "Read more". */}
                <RichText text={description} style={styles.description} maxChars={expanded ? undefined : DESCRIPTION_PREVIEW} />
                {isRichTextTruncated(description, DESCRIPTION_PREVIEW) ? (
                  <Pressable onPress={() => setExpanded((v) => !v)} hitSlop={8} style={styles.moreRow}>
                    <ThemedText style={styles.more}>{expanded ? t('event.showLess') : t('event.readMore')}</ThemedText>
                    <SymbolView name={expanded ? 'chevron.up' : 'chevron.forward'} tintColor={theme.text} size={12} />
                  </Pressable>
                ) : null}
              </View>
            </>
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

          {facts.length || saleLines(event).length ? (
            <>
              <View style={[styles.section, panel]}>
                <ThemedText style={styles.sectionTitle}>{t('event.goodToKnow')}</ThemedText>
                {facts.length ? (
                  <View style={[styles.card, { backgroundColor: theme.background, borderColor: theme.border }]}>
                    <ThemedText style={styles.cardTitle}>{t('event.highlights')}</ThemedText>
                    {facts.map((f) => (
                      <View key={f.text} style={styles.factRow}>
                        <SymbolView name={f.icon} tintColor={theme.textSecondary} size={16} />
                        <ThemedText style={styles.factRowText} themeColor="textSecondary">
                          {f.text}
                        </ThemedText>
                      </View>
                    ))}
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
              </View>
            </>
          ) : null}

          {address ? (
            <>
              <View style={[styles.section, panel]}>
                <ThemedText style={styles.sectionTitle}>{t('event.location')}</ThemedText>
                <View>
                  <ThemedText style={styles.placeName}>{place ?? address}</ThemedText>
                  {place && place !== address ? (
                    <ThemedText style={styles.description} themeColor="textSecondary">
                      {place && address.startsWith(`${place}, `) ? address.slice(place.length + 2) : address}
                    </ThemedText>
                  ) : null}
                </View>
                {event.venue?.lat && event.venue?.lng ? <VenueMap lat={event.venue.lat} lng={event.venue.lng} onPress={() => openMaps(event)} /> : null}
                <Pressable onPress={() => openMaps(event)} style={({ pressed }) => [styles.outlineBtn, { borderColor: theme.text, opacity: pressed ? 0.7 : 1 }]}>
                  <SymbolView name="arrow.triangle.turn.up.right.diamond" tintColor={theme.text} size={17} />
                  <ThemedText style={styles.btnText}>{t('event.getDirections')}</ThemedText>
                </Pressable>
              </View>
            </>
          ) : null}

          {host ? (
            <>
              <View style={[styles.section, panel]}>
                <ThemedText style={styles.sectionTitle}>{t('event.organizedBy')}</ThemedText>
                <View style={[styles.card, styles.organizer, { backgroundColor: theme.background, borderColor: theme.border }]}>
                  <View style={styles.organizerTop}>
                    <View style={[styles.organizerAvatar, { backgroundColor: theme.tint }]}>
                      <ThemedText style={[styles.organizerInitial, { color: theme.onTint }]}>{host.charAt(0)}</ThemedText>
                    </View>
                    <ThemedText style={styles.organizerName}>{host}</ThemedText>
                  </View>
                  {organizerLinks ? (
                    <View style={styles.organizerBtns}>
                      {event.organizer?.website ? (
                        <Pressable
                          onPress={() => Linking.openURL(event.organizer!.website!).catch(() => {})}
                          style={({ pressed }) => [styles.solidBtn, { backgroundColor: theme.tint, opacity: pressed ? 0.85 : 1 }]}>
                          <ThemedText style={[styles.btnText, { color: theme.onTint }]}>{t('event.website')}</ThemedText>
                        </Pressable>
                      ) : null}
                      {event.organizer?.instagram ? (
                        <Pressable
                          onPress={() => Linking.openURL(`https://www.instagram.com/${event.organizer!.instagram}/`).catch(() => {})}
                          accessibilityLabel={t('event.followOrganizer', { name: host })}
                          style={({ pressed }) => [styles.outlineBtn, { flex: 1, borderColor: theme.text, opacity: pressed ? 0.7 : 1 }]}>
                          <ThemedText style={styles.btnText}>{t('event.instagram')}</ThemedText>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              </View>
            </>
          ) : null}

          {details.app && !cancelled ? (
            <Pressable
              onPress={() => Linking.openURL(details.app!.url).catch(() => {})}
              accessibilityRole="link"
              style={({ pressed }) => [styles.linkRow, panel, { borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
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
            <Pressable onPress={() => Linking.openURL(webUrl).catch(() => {})} style={[styles.linkRow, panel, { borderColor: theme.border }]}>
              <SymbolView name="link" tintColor={theme.text} size={17} />
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText style={styles.linkText}>{t('event.moreInfo')}</ThemedText>
                <ThemedText style={styles.linkSub} themeColor="textSecondary" numberOfLines={1}>
                  {siteName(webUrl)}
                </ThemedText>
              </View>
              <SymbolView name="arrow.up.right" tintColor={theme.textTertiary} size={13} />
            </Pressable>
          ) : null}

          {related?.length ? (
            <>
              <View style={[styles.section, panel]}>
                <ThemedText style={styles.sectionTitle}>{t('event.alsoLike')}</ThemedText>
                <View style={{ gap: Spacing.three + 2 }}>
                  {related.map((e) => (
                    <RelatedRow key={e.id} event={e} />
                  ))}
                </View>
              </View>
            </>
          ) : null}
        </View>
      </Animated.ScrollView>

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

      {/* Top bar: back, the name once it has scrolled away, share, save, like. */}
      <View style={[styles.topBar, { paddingTop: insets.top, height: insets.top + BAR_HEIGHT, backgroundColor: theme.surface }]}>
        <BarButton icon="chevron.backward" onPress={() => router.back()} />
        <Animated.View
          style={{
            flex: 1,
            opacity: titleBottom
              ? scrollY.interpolate({ inputRange: [titleBottom - 30, titleBottom], outputRange: [0, 1], extrapolate: 'clamp' })
              : 0,
          }}>
          <ThemedText style={styles.barTitle} numberOfLines={1}>
            {text.title}
          </ThemedText>
        </Animated.View>
        <BarButton icon="square.and.arrow.up" onPress={() => shareEvent(event)} />
        {!cancelled ? <SaveButton eventId={event.id} variant="plain" size={36} /> : null}
        <LikeButton eventId={event.id} count={event.likes} size={24} />
      </View>

      {/* Sticky bar: the price and date, and what to do about it. */}
      <View style={[styles.bottomBar, { paddingBottom: barBottom, backgroundColor: theme.surface, borderTopColor: theme.border }]}>
        <View style={{ flex: 1 }}>
          {priceOf(event) ?? tickets?.title ? (
            <ThemedText style={styles.barPrice} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {priceOf(event) ?? tickets?.title}
            </ThemedText>
          ) : null}
          <ThemedText style={styles.barDate} themeColor="textSecondary" numberOfLines={1}>
            {formatCardWhen(asOfNextDate(event))}
          </ThemedText>
        </View>
        {/* With tickets, the ticket is the main action and Going sits beside it as a round check. */}
        {!cancelled && attendable && canTicket ? (
          <Pressable
            onPress={() => (rsvp === 'going' ? manageGoing(event) : markGoing(event))}
            accessibilityRole="button"
            accessibilityLabel={rsvp === 'going' ? t('event.going') : t('event.imGoing')}
            style={({ pressed }) => [
              styles.goingRound,
              rsvp === 'going' ? { backgroundColor: theme.tint } : { borderColor: theme.tint, borderWidth: 1.5 },
              { opacity: pressed ? 0.8 : 1 },
            ]}>
            <SymbolView name="checkmark" tintColor={rsvp === 'going' ? theme.onTint : theme.tint} size={18} weight="bold" />
          </Pressable>
        ) : null}
        {canTicket ? (
          <Pressable onPress={openTickets} style={({ pressed }) => [styles.cta, { backgroundColor: theme.tint, opacity: pressed ? 0.85 : 1 }]}>
            <ThemedText style={[styles.ctaText, { color: theme.onTint }]}>{ticketLabel}</ThemedText>
          </Pressable>
        ) : !cancelled && attendable ? (
          <Pressable
            onPress={() => (rsvp === 'going' ? manageGoing(event) : markGoing(event))}
            style={({ pressed }) => [
              styles.cta,
              rsvp === 'going' ? { backgroundColor: theme.tintSoft, borderColor: theme.tint, borderWidth: 1.5 } : { backgroundColor: theme.tint },
              { opacity: pressed ? 0.85 : 1 },
            ]}>
            <SymbolView name={rsvp === 'going' ? 'checkmark.circle.fill' : 'hand.raised.fill'} tintColor={rsvp === 'going' ? theme.tint : theme.onTint} size={17} />
            <ThemedText style={[styles.ctaText, { color: rsvp === 'going' ? theme.tint : theme.onTint }]}>
              {rsvp === 'going' ? t('event.going') : t('event.imGoing')}
            </ThemedText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Every date on its own row, day on the left and time on the right, under a heading for each month. */
function DateList({ dates }: { dates: ReturnType<typeof upcomingDates> }) {
  const theme = useTheme();
  const months = new Set(dates.map((d) => formatMonth(d.starts_at)));
  return (
    <View style={styles.dateList}>
      {dates.map((d, i) => {
        const month = formatMonth(d.starts_at);
        const showMonth = months.size > 1 && (i === 0 || formatMonth(dates[i - 1].starts_at) !== month);
        const time = d.all_day ? t('dates.allDay') : d.ends_at ? `${formatTime(d.starts_at)} – ${formatTime(d.ends_at)}` : formatTime(d.starts_at);
        const cancelled = d.status === 'cancelled';
        const extra = [d.label, d.location?.split(',')[0], cancelled ? t('event.cancelled') : null].filter(Boolean).join(' · ');
        return (
          <View key={d.starts_at}>
            {showMonth ? <ThemedText style={styles.dateMonth} themeColor="textSecondary">{month}</ThemedText> : null}
            <View style={[styles.dateRow, { borderTopColor: theme.border }, showMonth || i === 0 ? { borderTopWidth: 0 } : null]}>
              <View style={{ flex: 1 }}>
                <ThemedText style={[styles.dateDay, cancelled && { textDecorationLine: 'line-through' }]}>{formatShortDate(d.starts_at)}</ThemedText>
                {extra ? <ThemedText style={styles.dateExtra} themeColor="textSecondary">{extra}</ThemedText> : null}
              </View>
              <ThemedText style={styles.dateTime} themeColor="textSecondary">{time}</ThemedText>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** One line of "You might also like": photo, name, when and where, price, heart. */
function RelatedRow({ event }: { event: EventItem }) {
  const place = event.venue?.name ?? event.location_text?.split(',')[0];
  const price = priceOf(event);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/event/[id]', params: { id: event.id } })}
      style={({ pressed }) => [styles.related, { opacity: pressed ? 0.7 : 1 }]}>
      <EventArtwork event={event} style={styles.relatedArt} iconSize={26} />
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText style={styles.relatedTitle} numberOfLines={2}>
          {eventText(event).title}
        </ThemedText>
        <ThemedText style={styles.relatedSub} themeColor="textSecondary" numberOfLines={1}>
          {[formatCardWhen(event), place].filter(Boolean).join(' · ')}
        </ThemedText>
        {price ? <ThemedText style={styles.relatedPrice}>{price}</ThemedText> : null}
      </View>
      <LikeButton eventId={event.id} count={0} size={21} />
    </Pressable>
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

function BarButton({ icon, onPress, style }: { icon: SFSymbol; onPress: () => void; style?: object }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={6} style={({ pressed }) => [styles.barBtn, style, { opacity: pressed ? 0.6 : 1 }]}>
      <SymbolView name={icon} tintColor={theme.text} size={20} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: { padding: Spacing.two + 2, gap: Spacing.two + 2 },
  hairline: { height: StyleSheet.hairlineWidth },
  heading: { gap: 6 },
  tag: { alignSelf: 'flex-start', borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  tagText: { fontSize: 12, lineHeight: 16, fontWeight: 800, letterSpacing: 0.3 },
  title: { fontSize: 29, lineHeight: 35, fontWeight: 800, letterSpacing: -0.7, marginBottom: 2 },
  subline: { fontSize: 17, lineHeight: 24 },
  sublineSmall: { fontSize: 15, lineHeight: 22 },
  whenRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  calendarBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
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
  datesToggle: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: Radius.md, paddingVertical: 11, paddingHorizontal: Spacing.three },
  datesToggleText: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: 700 },
  dateList: { paddingTop: Spacing.two },
  dateMonth: { fontSize: 13, lineHeight: 18, fontWeight: 800, marginTop: Spacing.two, marginBottom: 2 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  dateDay: { fontSize: 16, lineHeight: 21, fontWeight: 600 },
  dateExtra: { fontSize: 13, lineHeight: 18 },
  dateTime: { fontSize: 15, lineHeight: 20 },
  host: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  hostAvatar: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  hostInitial: { fontSize: 22, lineHeight: 28, fontWeight: 800 },
  hostBy: { flex: 1, fontSize: 18, lineHeight: 24 },
  hostName: { fontSize: 18, lineHeight: 24, fontWeight: 700 },
  section: { gap: Spacing.three, borderRadius: Radius.xl, padding: Spacing.three + 4 },
  sectionTitle: { fontSize: 22, lineHeight: 28, fontWeight: 800, letterSpacing: -0.3 },
  description: { fontSize: 16, lineHeight: 24 },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  more: { fontSize: 16, lineHeight: 22, fontWeight: 700 },
  spin: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.lg, padding: 14 },
  spinText: { fontSize: 16, lineHeight: 22, fontWeight: 600 },
  fact: { flexDirection: 'row', gap: Spacing.three, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: Radius.xl, padding: Spacing.three },
  factBadge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-8deg' }] },
  factLabel: { fontSize: 13, lineHeight: 17, fontWeight: 800, letterSpacing: 0.3 },
  factText: { fontSize: 15, lineHeight: 22, fontWeight: 500 },
  card: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three + 2, gap: Spacing.two + 2 },
  cardTitle: { fontSize: 16, lineHeight: 22, fontWeight: 700 },
  factRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two + 2 },
  factRowText: { flex: 1, fontSize: 15, lineHeight: 21 },
  saleBox: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.lg, padding: Spacing.three },
  saleMain: { fontSize: 15, lineHeight: 20, fontWeight: 700 },
  saleSub: { fontSize: 13, lineHeight: 18, fontWeight: 500 },
  placeName: { fontSize: 17, lineHeight: 24, fontWeight: 700 },
  outlineBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two, borderWidth: 1.5, borderRadius: Radius.pill, paddingVertical: 12, paddingHorizontal: Spacing.three },
  solidBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.pill, paddingVertical: 13, paddingHorizontal: Spacing.three },
  btnText: { fontSize: 16, lineHeight: 22, fontWeight: 700 },
  organizer: { gap: Spacing.three + 2 },
  organizerTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  organizerAvatar: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  organizerInitial: { fontSize: 30, lineHeight: 36, fontWeight: 800 },
  organizerName: { flex: 1, fontSize: 20, lineHeight: 26, fontWeight: 700 },
  organizerBtns: { flexDirection: 'row', gap: Spacing.two + 2 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three },
  linkText: { flex: 1, fontSize: 15, fontWeight: 600 },
  linkSub: { fontSize: 13, lineHeight: 18 },
  related: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  relatedArt: { width: 92, height: 92, borderRadius: Radius.lg, overflow: 'hidden' },
  relatedTitle: { fontSize: 17, lineHeight: 22, fontWeight: 700, letterSpacing: -0.2 },
  relatedSub: { fontSize: 14, lineHeight: 19 },
  relatedPrice: { fontSize: 15, lineHeight: 20, fontWeight: 700 },
  viewer: { flex: 1, backgroundColor: '#000' },
  viewerClose: { position: 'absolute', end: Spacing.three, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  heartPop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.three },
  barBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 17, lineHeight: 22, fontWeight: 700 },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 2,
    paddingHorizontal: Spacing.four - 4,
    paddingTop: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  barPrice: { fontSize: 17, lineHeight: 22, fontWeight: 800 },
  barDate: { fontSize: 14, lineHeight: 19 },
  goingRound: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  cta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two, paddingVertical: 14, paddingHorizontal: Spacing.four, borderRadius: Radius.pill },
  ctaText: { fontSize: 16, fontWeight: 800 },
});
