/**
 * Event detail (docs/v2-spec 03, design/reference/Event.dc.html): poster hero, host, When / Where / Entry,
 * banners (Date TBA, changed, cancelled, ended), About, dates, Who's going with "Go with your crew", Vibe check,
 * Getting there, Event wall, organizer, similar events, and the Interested / I'm going bar.
 * Anything the source didn't say (events.needs) reads "Details coming soon", never a guess.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CheckInCard } from '@/components/check-in-card';
import { LikeButton } from '@/components/like-button';
import { Collapse } from '@/components/collapse';
import { EnTag, EventRow, Poster, priceDetailOf } from '@/components/event-card';
import { isRichTextTruncated, RichText } from '@/components/rich-text';
import { Text } from '@/components/themed-text';
import { AvatarStack, Button, Card, IconButton, Pill, SectionHeader } from '@/components/ui';
import { VenueMap } from '@/components/venue-map';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { categoryName, intlLocale, t } from '@/i18n';
import { addToCalendar } from '@/lib/add-to-calendar';
import { eventDetails, eventFacts, eventStory, eventText, getEvent, getRelated, logPromotion, promotionFor, sendGoingEmail, type EventItem } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { asOfNextDate, dayLine, formatMonth, formatShortDate, runLine, timeRange, upcomingDates } from '@/lib/dates';
import { expectations } from '@/lib/expect';
import { enableNotifications, getNotifyState, pushAvailable } from '@/lib/notifications';
import { useSaved } from '@/lib/saved';
import { shareEvent } from '@/lib/share';
import { getEventSocial, startPlan, useFollow, type EventSocial } from '@/lib/social';
import { useTheme } from '@/lib/theme';

const HERO = 400;
const DESCRIPTION_PREVIEW = 320;

export default function EventDetailScreen() {
  const { id, notice } = useLocalSearchParams<{ id: string; notice?: string }>();
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { statuses, setStatus, version } = useSaved();
  const { user, profile } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [allDates, setAllDates] = useState(false);

  const { data, loading, error, refresh, reload } = useAsync(async () => {
    const [event, promotionId, social] = await Promise.all([getEvent(id), promotionFor(id), getEventSocial(id)]);
    if (promotionId) logPromotion(promotionId, 'tap');
    return { event, promotionId, social };
  }, [id, version]);
  const event = data?.event ?? null;
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      reload();
    }, [reload]),
  );
  const ended = !!event && isEnded(event);
  const { data: related } = useAsync(() => (event && event.kind === 'event' ? getRelated(event, ended ? 6 : 4) : Promise.resolve([])), [event?.id, ended]);

  if (!event) {
    return (
      <View style={[styles.center, { backgroundColor: p.bg }]}>
        <View style={{ position: 'absolute', top: insets.top + 8, start: 16 }}>
          <IconButton icon="chevron.backward" label={t('onboarding.back')} onPress={() => router.back()} />
        </View>
        {loading ? (
          <ActivityIndicator color={p.muted} />
        ) : (
          <View style={{ alignItems: 'center', gap: Spacing.three, padding: Spacing.five }}>
            <Text color="muted" style={{ textAlign: 'center' }}>
              {error ? t('states.loadError') : t('event.notListed')}
            </Text>
            {error ? <Button label={t('states.retry')} variant="ghost" onPress={refresh} /> : null}
          </View>
        )}
      </View>
    );
  }

  const rsvp = statuses.get(event.id) ?? null;
  const tba = event.date_status === 'tba' || !event.starts_at;
  const cancelled = event.status === 'cancelled';
  const attendable = event.kind === 'event' && !cancelled && !ended;
  const text = eventText(event);
  const facts = eventFacts(event);
  const story = eventStory(event);
  const details = eventDetails(event);
  const description = event.text_flags?.length ? null : text.description;
  const needs = new Set(event.needs ?? []);
  const next = tba ? null : asOfNextDate(event);
  const dates = upcomingDates(event);
  const social = data?.social;

  const markGoing = async () => {
    if (user && !profile?.username) {
      Alert.alert(t('username.neededTitle'), t('username.neededMsg'), [
        { text: t('event.notNow'), style: 'cancel' },
        { text: t('username.choose'), onPress: () => router.push('/edit-profile') },
      ]);
      return;
    }
    if (!(await setStatus(event.id, 'going'))) return;
    sendGoingEmail(event.id);
    const notify = await getNotifyState();
    const offerReminder = pushAvailable && !notify.enabled;
    Alert.alert(t('event.goingAlertTitle'), offerReminder ? t('event.goingAlertMsgRemind') : t('event.goingAlertMsg'), [
      { text: t('event.notNow'), style: 'cancel' },
      { text: t('event.addToCalendar'), onPress: () => addToCalendar(event) },
      ...(offerReminder ? [{ text: t('event.remindMe'), onPress: () => void enableNotifications() }] : []),
    ]);
  };
  const manageGoing = () =>
    Alert.alert(t('event.youreGoing'), undefined, [
      { text: t('event.addToCalendar'), onPress: () => addToCalendar(event) },
      { text: t('ev.startPlan'), onPress: () => startPlan(event.id) },
      { text: t('event.changeInterested'), onPress: () => setStatus(event.id, 'interested') },
      { text: t('event.notGoing'), style: 'destructive', onPress: () => setStatus(event.id, null) },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  const openTickets = () => {
    if (data?.promotionId) logPromotion(data.promotionId, 'ticket');
    WebBrowser.openBrowserAsync(event.ticket_url!);
  };

  const whenTitle = tba ? t('pills.dateTba') : dates.length > 1 ? (runLine(event)?.split(' · ')[0] ?? dayLine(next!.starts_at)) : dayLine(next!.starts_at);
  const whenSub = tba
    ? event.last_known
      ? t('ev.lastHeld', { date: lastKnownLabel(event.last_known) })
      : null
    : needs.has('start time') || needs.has('times')
      ? t('states.detailsSoon')
      : next!.all_day
        ? (event.hours_text ?? t('dates.allDay'))
        : `${timeRange(next!.starts_at, next!.ends_at)}${dates.length > 1 && runLine(event)?.includes(t('dates.nightly')) ? ` ${t('dates.nightly').toLowerCase()}` : ''}`;
  const priceLine = needs.has('ticket price') || needs.has('price') || needs.has('fee') ? (facts.price ?? t('states.detailsSoon')) : (priceDetailOf(event) ?? facts.price);
  const heroChip = [event.category ? categoryName(event.category) : null].filter(Boolean).join(' · ').toLocaleUpperCase();

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 + insets.bottom }} showsVerticalScrollIndicator={false}>
        {/* Hero */}
        <Poster event={event} style={{ height: HERO + insets.top }} rounded={false}>
          <View style={[styles.heroShade, event.image_url && { backgroundColor: 'rgba(11,16,32,0.5)' }]} />
          <View style={[styles.heroBody, { paddingTop: insets.top + 8 }]}>
            <View style={styles.topBar}>
              <IconButton icon="chevron.backward" label={t('onboarding.back')} tone="overlay" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={[styles.heartPill, { backgroundColor: 'rgba(11,16,32,0.55)' }]}>
                  <LikeButton eventId={event.id} count={event.likes ?? 0} onImage size={19} />
                </View>
                <IconButton icon="square.and.arrow.up" label={t('ev.share')} tone="overlay" onPress={() => shareEvent(event)} />
                {attendable || tba ? (
                  <IconButton
                    icon={rsvp ? 'bookmark.fill' : 'bookmark'}
                    label={rsvp ? t('ev.saved') : t('ev.save')}
                    tone="overlay"
                    onPress={() => setStatus(event.id, rsvp ? null : 'interested')}
                  />
                ) : null}
              </View>
            </View>
            <View style={{ gap: 10 }}>
              {heroChip ? <Pill kind="accent" label={heroChip} /> : null}
              <Text variant="display" style={{ color: event.image_url ? '#FFFFFF' : p.ink }} accessibilityRole="header">
                {text.title}
              </Text>
            </View>
          </View>
        </Poster>

        <View style={styles.body}>
          {/* Banners */}
          {cancelled ? <Banner tone="danger" icon="xmark.octagon.fill" text={t('ev.cancelledBanner')} /> : null}
          {!cancelled && ended ? <Banner tone="muted" icon="clock.badge.checkmark" text={t('ev.endedBanner')} /> : null}
          {notice === 'changed' && !cancelled ? <Banner tone="accent" icon="exclamationmark.circle.fill" text={t('ev.changedBanner')} /> : null}
          {tba ? <Banner tone="muted" icon="calendar.badge.clock" text={t('ev.tbaBanner')} /> : null}

          {/* When / Where / Entry */}
          <View style={styles.tiles}>
            <Tile label={t('ev.when')} title={whenTitle} sub={whenSub} />
            <Tile
              label={t('ev.where')}
              title={needs.has('street address') && !facts.venue ? t('states.detailsSoon') : (facts.venue ?? t('states.detailsSoon'))}
              sub={facts.city && facts.city !== facts.venue ? facts.city : null}
            />
            <Tile label={t('ev.entry')} title={event.ticket_url ? t('ev.tickets') : (priceLine ?? t('states.detailsSoon'))} sub={event.ticket_url ? priceLine : facts.registration} />
          </View>

          {/* Host */}
          {facts.organizer ? <HostRow event={event} name={facts.organizer} /> : null}

          {/* About */}
          {description ? (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text variant="section">{t('ev.about')}</Text>
                <EnTag show={facts.untranslated} />
              </View>
              <RichText text={description} style={{ fontSize: 16, lineHeight: 24 }} maxChars={expanded ? undefined : DESCRIPTION_PREVIEW} />
              {isRichTextTruncated(description, DESCRIPTION_PREVIEW) ? (
                <Pressable onPress={() => setExpanded((v) => !v)} hitSlop={8} accessibilityRole="button" style={{ minHeight: 32, justifyContent: 'center' }}>
                  <Text variant="smallStrong" color="accentText">
                    {expanded ? t('event.showLess') : t('event.readMore')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {/* Did you know */}
          {story.funFact ? (
            <View style={[styles.fact, { backgroundColor: p.card, borderColor: p.accent }]}>
              <View style={[styles.factBadge, { backgroundColor: p.accent }]}>
                <SymbolView name="lightbulb.fill" tintColor={p.onAccent} size={16} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="eyebrow" color="accentText">
                  {t('event.didYouKnow').toLocaleUpperCase()}
                </Text>
                <Text variant="small">{story.funFact}</Text>
              </View>
            </View>
          ) : null}

          {/* All dates */}
          {dates.length > 1 ? (
            <Card padded={false} style={{ overflow: 'hidden' }}>
              <Pressable
                onPress={() => setAllDates((v) => !v)}
                accessibilityRole="button"
                accessibilityState={{ expanded: allDates }}
                style={({ pressed }) => [styles.datesHead, pressed && { opacity: 0.8 }]}>
                <SymbolView name="calendar" tintColor={p.accentText} size={18} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{t('ev.allDates')}</Text>
                  <Text variant="caption" color="muted">
                    {runLine(event) ?? ''}
                  </Text>
                </View>
                <SymbolView name={allDates ? 'chevron.up' : 'chevron.down'} tintColor={p.muted} size={13} />
              </Pressable>
              <Collapse open={allDates}>
                <DateList dates={dates} />
              </Collapse>
            </Card>
          ) : null}

          {/* Good to know: price, registration, what to expect, on-sale dates */}
          <GoodToKnow event={event} priceLine={priceLine} registration={facts.registration} details={details} />

          {/* Who's going */}
          {attendable && !tba ? <WhoIsGoing event={event} social={social} /> : null}

          {/* Check in (on now, with an RSVP) */}
          {attendable && rsvp && social?.live ? <CheckInCard eventId={event.id} checkedIn={social.checkedIn} onChange={reload} /> : null}

          {/* Vibe check */}
          {attendable && !tba && next && isLiveOrToday(next) ? <VibeCheck social={social} /> : null}

          {/* Getting there */}
          {!tba ? <GettingThere event={event} /> : null}

          {/* Event wall */}
          {attendable && !tba ? <EventWall event={event} rsvp={!!rsvp} social={social} /> : null}

          {/* Organizer */}
          {facts.organizer && (event.organizer?.phone || event.phone || event.organizer?.website) ? <OrganizerCard event={event} name={facts.organizer} /> : null}

          {/* Similar */}
          {related?.length ? (
            <View style={{ gap: 12 }}>
              <Text variant="section">{ended || cancelled ? t('ev.similar') : t('event.alsoLike')}</Text>
              {related.map((e) => (
                <EventRow key={e.id} event={e} />
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Bottom bar */}
      {tba ? (
        <View style={[styles.bar, { paddingBottom: insets.bottom + 10, backgroundColor: p.bg, borderTopColor: p.line }]}>
          <Button
            label={rsvp ? t('ev.notifyOn') : t('ev.notifyWhenSet')}
            icon={rsvp ? 'bell.fill' : 'bell'}
            variant={rsvp ? 'ghost' : 'primary'}
            onPress={() => setStatus(event.id, rsvp ? null : 'interested')}
            style={{ flex: 1 }}
          />
        </View>
      ) : attendable ? (
        <View style={[styles.bar, { paddingBottom: insets.bottom + 10, backgroundColor: p.bg, borderTopColor: p.line }]}>
          {event.ticket_url && !event.sold_out ? (
            <Button label={t('ev.tickets')} variant="secondary" icon="ticket" onPress={openTickets} style={{ flex: 1 }} />
          ) : (
            <Button
              label={t('ev.interested')}
              variant={rsvp === 'interested' ? 'ghost' : 'secondary'}
              icon={rsvp === 'interested' ? 'star.fill' : 'star'}
              onPress={() => setStatus(event.id, rsvp === 'interested' ? null : 'interested')}
              style={{ flex: 1 }}
            />
          )}
          <Button
            label={rsvp === 'going' ? t('ev.youreGoing') : t('ev.going')}
            icon={rsvp === 'going' ? 'checkmark.circle.fill' : undefined}
            onPress={rsvp === 'going' ? manageGoing : markGoing}
            style={{ flex: 1.4 }}
          />
        </View>
      ) : null}
    </View>
  );
}

/** Every date has passed (or the single date has). */
function isEnded(e: EventItem): boolean {
  if (e.date_status === 'tba' || !e.starts_at) return false;
  const ends = [e.ends_at ?? e.starts_at, ...(e.sessions ?? []).map((s) => s.ends_at ?? s.starts_at)];
  return ends.every((d) => new Date(d).getTime() < Date.now());
}

function isLiveOrToday(s: { starts_at: string; ends_at: string | null }) {
  const now = Date.now();
  return new Date(s.starts_at).getTime() - now < 12 * 3_600_000 && new Date(s.ends_at ?? s.starts_at).getTime() > now - 3_600_000;
}

/** "May 25, 2026" or "Aug 7 to 9, 2026" from the seed's last_known. */
function lastKnownLabel(v: string): string {
  const [a, b] = v.split('/');
  const fmt = (d: string) => new Date(`${d}T17:00:00Z`).toLocaleDateString(intlLocale(), { month: 'short', day: 'numeric', year: 'numeric' });
  return b ? t('dates.range', { a: fmt(a), b: fmt(b) }) : fmt(a);
}

function Banner({ tone, icon, text }: { tone: 'danger' | 'accent' | 'muted'; icon: SFSymbol; text: string }) {
  const p = useTheme();
  const look = tone === 'danger' ? { bg: p.danger, fg: p.dark ? p.ink : '#FFFFFF' } : tone === 'accent' ? { bg: p.accent, fg: p.onAccent } : { bg: p.chip, fg: p.text };
  return (
    <View style={[styles.banner, { backgroundColor: look.bg }]} accessibilityRole="alert">
      <SymbolView name={icon} tintColor={look.fg} size={18} />
      <Text variant="smallStrong" style={{ color: look.fg, flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}

function HostRow({ event, name }: { event: EventItem; name: string }) {
  const p = useTheme();
  const { following, toggle, available } = useFollow(event.organizer_id ?? null);
  return (
    <View style={styles.host}>
      <View style={[styles.hostAvatar, { backgroundColor: p.accent }]}>
        <Text variant="bodyStrong" style={{ color: p.onAccent }} maxFontSizeMultiplier={1.2}>
          {name.charAt(0).toUpperCase()}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="caption" color="muted">
          {t('ev.hostedBy')}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </Text>
          {event.organizer?.verified ? <SymbolView name="checkmark.seal.fill" tintColor={p.accentText} size={15} accessibilityLabel={t('ev.verified')} /> : null}
        </View>
      </View>
      {available ? (
        <Pressable
          onPress={toggle}
          accessibilityRole="button"
          accessibilityState={{ selected: following }}
          style={[styles.follow, { borderColor: following ? p.chip : p.line2, backgroundColor: following ? p.chip : 'transparent' }]}>
          <Text variant="smallStrong">{following ? t('ev.following') : t('ev.follow')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Tile({ label, title, sub }: { label: string; title: string; sub?: string | null }) {
  const p = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: p.card, borderColor: p.line }]}>
      <Text variant="eyebrow" color="muted" maxFontSizeMultiplier={1.6}>
        {label.toLocaleUpperCase()}
      </Text>
      <Text variant="smallStrong" numberOfLines={4} maxFontSizeMultiplier={2}>
        {title}
      </Text>
      {sub ? (
        <Text variant="caption" color="muted" numberOfLines={4} maxFontSizeMultiplier={2}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

function DateList({ dates }: { dates: ReturnType<typeof upcomingDates> }) {
  const p = useTheme();
  const months = new Set(dates.map((d) => formatMonth(d.starts_at)));
  return (
    <View style={{ paddingHorizontal: 18, paddingBottom: 10 }}>
      {dates.map((d, i) => {
        const month = formatMonth(d.starts_at);
        const showMonth = months.size > 1 && (i === 0 || formatMonth(dates[i - 1].starts_at) !== month);
        const cancelled = d.status === 'cancelled';
        return (
          <View key={d.starts_at}>
            {showMonth ? (
              <Text variant="eyebrow" color="muted" style={{ marginTop: 12, marginBottom: 2 }}>
                {month.toLocaleUpperCase()}
              </Text>
            ) : null}
            <View style={[styles.dateRow, { borderTopColor: p.line }, (showMonth || i === 0) && { borderTopWidth: 0 }]}>
              <Text variant="small" style={[{ flex: 1 }, cancelled && { textDecorationLine: 'line-through' }]}>
                {formatShortDate(d.starts_at)}
                {d.label ? ` · ${d.label}` : ''}
              </Text>
              <Text variant="small" color="muted">
                {cancelled ? t('pills.cancelled') : d.all_day ? t('dates.allDay') : timeRange(d.starts_at, d.ends_at)}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function GoodToKnow({ event, priceLine, registration, details }: { event: EventItem; priceLine: string | null; registration: string | null; details: ReturnType<typeof eventDetails> }) {
  const p = useTheme();
  const rows: { icon: SFSymbol; label: string; text: string }[] = [
    ...(priceLine ? [{ icon: 'ticket' as SFSymbol, label: t('ev.price'), text: priceLine }] : []),
    ...(registration ? [{ icon: 'pencil.and.list.clipboard' as SFSymbol, label: t('ev.registration'), text: registration }] : []),
    ...(details.hours ? [{ icon: 'clock' as SFSymbol, label: '', text: details.hours }] : []),
    ...expectations(event).map((text) => ({ icon: 'checkmark.circle' as SFSymbol, label: '', text })),
    ...details.tips.map((text) => ({ icon: 'checkmark.circle' as SFSymbol, label: '', text })),
    ...saleLines(event).map((text) => ({ icon: 'calendar.badge.clock' as SFSymbol, label: '', text })),
  ];
  if (!rows.length) return null;
  return (
    <Card style={{ gap: 12 }}>
      <Text variant="section">{t('event.goodToKnow')}</Text>
      {rows.map((r) => (
        <View key={`${r.label}${r.text}`} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
          <SymbolView name={r.icon} tintColor={p.muted} size={17} style={{ marginTop: 2 }} />
          <View style={{ flex: 1 }}>
            {r.label ? (
              <Text variant="caption" color="muted">
                {r.label}
              </Text>
            ) : null}
            <Text variant="small">{r.text}</Text>
          </View>
        </View>
      ))}
    </Card>
  );
}

/** "Tickets go on sale Wed, Nov 4 · 9 AM" and the presale and online line, while still ahead. */
function saleLines(e: EventItem): string[] {
  const now = Date.now();
  const at = (iso: string) => (e.sale_time_known ? `${formatShortDate(iso)} · ${timeRange(iso)}` : formatShortDate(iso));
  const lines: string[] = [];
  if (e.on_sale_at && Date.parse(e.on_sale_at) > now) lines.push(t('event.onSale', { when: at(e.on_sale_at) }));
  if (e.presale_at && Date.parse(e.presale_at) > now) lines.push(t('event.presale', { when: at(e.presale_at) }));
  if (e.sale_queue_at && Date.parse(e.sale_queue_at) > now) lines.push(t('event.queue', { when: at(e.sale_queue_at) }));
  return lines;
}

function WhoIsGoing({ event, social }: { event: EventItem; social?: EventSocial }) {
  const p = useTheme();
  const { user } = useAuth();
  const friends = social?.friends ?? [];
  return (
    <Card style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <Text variant="section">{t('ev.whosGoing')}</Text>
        {event.going || event.interested ? (
          <Text variant="caption" color="muted">
            {[event.going ? t('cards.going', { count: event.going }) : null, event.interested ? t('cards.interested', { count: event.interested }) : null].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
      </View>
      {friends.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <AvatarStack people={friends} extra={Math.max(0, (social?.friendCount ?? 0) - friends.length)} size={36} />
          <Text variant="small" color="soft" style={{ flex: 1 }}>
            {t('ev.friendsGoing', { count: social?.friendCount ?? friends.length })}
          </Text>
        </View>
      ) : (
        <Text variant="small" color="muted">
          {user ? t('ev.noFriends') : t('ev.signInFriends')}
        </Text>
      )}
      <Pressable
        onPress={() => (user ? startPlan(event.id) : router.push('/sign-in'))}
        accessibilityRole="button"
        style={({ pressed }) => [styles.crew, { borderColor: p.line2, opacity: pressed ? 0.85 : 1 }]}>
        <View style={[styles.crewIcon, { backgroundColor: p.accent }]}>
          <SymbolView name="person.3.fill" tintColor={p.onAccent} size={18} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{t('ev.crewTitle')}</Text>
          <Text variant="caption" color="muted">
            {t('ev.crewSub')}
          </Text>
        </View>
        <SymbolView name="chevron.forward" tintColor={p.muted} size={13} />
      </Pressable>
    </Card>
  );
}

function VibeCheck({ social }: { social?: EventSocial }) {
  const v = social?.vibe;
  return (
    <View style={{ gap: 12 }}>
      <SectionHeader title={t('ev.vibe')} live />
      {v ? (
        <>
          <Text variant="caption" color="muted" style={{ marginTop: -6 }}>
            {t('ev.vibeFrom', { count: v.reports, time: v.ago })}
          </Text>
          <View style={styles.tiles}>
            <Tile label={t('ev.crowd')} title={v.crowd} />
            <Tile label={t('ev.line')} title={v.line} />
            <Tile label={t('ev.energy')} title={v.energy} />
          </View>
        </>
      ) : (
        <Text variant="small" color="muted">
          {t('ev.vibeNotEnough')}
        </Text>
      )}
    </View>
  );
}

function GettingThere({ event }: { event: EventItem }) {
  const facts = eventFacts(event);
  const address = facts.address;
  if (!address && !facts.venue) return null;
  return (
    <View style={{ gap: 12 }}>
      <Text variant="section">{t('ev.gettingThere')}</Text>
      <Card padded={false} style={{ overflow: 'hidden' }}>
        {event.venue?.lat && event.venue?.lng && !facts.offMap ? <VenueMap lat={event.venue.lat} lng={event.venue.lng} onPress={() => openMaps(event)} /> : null}
        <Row icon="arrow.triangle.turn.up.right.diamond.fill" title={t('ev.directions')} sub={facts.offMap && facts.city ? t('ev.offMap', { city: facts.city }) : address} onPress={() => openMaps(event)} last={!facts.parking && !event.venue?.accessibility?.length} />
        {facts.parking ? <Row icon="parkingsign.circle" title={t('ev.parking')} sub={facts.parking} last={!event.venue?.accessibility?.length} /> : null}
        {event.venue?.accessibility?.length ? <Row icon="figure.roll" title={t('ev.accessibility')} sub={event.venue.accessibility.join(' · ')} last /> : null}
      </Card>
    </View>
  );
}

function Row({ icon, title, sub, onPress, last }: { icon: SFSymbol; title: string; sub?: string | null; onPress?: () => void; last?: boolean }) {
  const p = useTheme();
  const body: ReactNode = (
    <>
      <View style={[styles.rowIcon, { backgroundColor: p.chip }]}>
        <SymbolView name={icon} tintColor={p.text} size={17} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{title}</Text>
        {sub ? (
          <Text variant="caption" color="muted" numberOfLines={3}>
            {sub}
          </Text>
        ) : null}
      </View>
      {onPress ? <SymbolView name="chevron.forward" tintColor={p.muted} size={13} /> : null}
    </>
  );
  const style = [styles.row, !last && { borderBottomWidth: 1, borderBottomColor: p.line }];
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [...style, pressed && { backgroundColor: p.chip }]}>
      {body}
    </Pressable>
  ) : (
    <View style={style}>{body}</View>
  );
}

function EventWall({ event, rsvp, social }: { event: EventItem; rsvp: boolean; social?: EventSocial }) {
  const p = useTheme();
  const count = social?.wallCount ?? 0;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="section">{t('ev.wall')}</Text>
        <Text variant="caption" color="muted">
          {t('ev.wallAttendees')}
        </Text>
      </View>
      <Pressable
        onPress={() => (rsvp ? router.push({ pathname: '/wall/[id]', params: { id: event.id } }) : undefined)}
        disabled={!rsvp}
        accessibilityRole={rsvp ? 'button' : undefined}
        style={[styles.wall, { backgroundColor: p.card, borderColor: p.line }]}>
        <SymbolView name={rsvp ? 'bubble.left.and.bubble.right.fill' : 'lock.fill'} tintColor={p.muted} size={18} />
        <Text variant="smallStrong" style={{ flex: 1 }}>
          {rsvp ? (count ? t('ev.wall') : t('ev.wallEmpty')) : t('ev.wallLocked')}
        </Text>
        {rsvp ? <SymbolView name="chevron.forward" tintColor={p.muted} size={13} /> : null}
      </Pressable>
    </View>
  );
}

function OrganizerCard({ event, name }: { event: EventItem; name: string }) {
  const phone = event.phone ?? event.organizer?.phone ?? null;
  const site = event.organizer?.website ?? null;
  return (
    <Card style={{ gap: 14 }}>
      <Text variant="eyebrow" color="muted">
        {t('ev.organizer').toLocaleUpperCase()}
      </Text>
      <Text variant="bodyStrong">{name}</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {phone ? <Button label={t('ev.call')} icon="phone.fill" variant="ghost" onPress={() => Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() => {})} style={{ flex: 1 }} /> : null}
        {site ? <Button label={t('ev.website')} icon="safari" variant="ghost" onPress={() => WebBrowser.openBrowserAsync(site)} style={{ flex: 1 }} /> : null}
      </View>
    </Card>
  );
}

function openMaps(e: EventItem) {
  const q = e.venue?.lat && e.venue?.lng ? `${e.venue.lat},${e.venue.lng}` : (e.venue?.address ?? e.location_text ?? '');
  Linking.openURL(`https://maps.apple.com/?q=${encodeURIComponent(q)}`).catch(() => {});
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  heroShade: { ...StyleSheet.absoluteFill },
  heroBody: { flex: 1, justifyContent: 'space-between', paddingHorizontal: Spacing.gutter, paddingBottom: 24 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between' },
  heartPill: { height: 44, minWidth: 44, borderRadius: 22, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  body: { padding: Spacing.gutter, gap: 22 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: Radius.lg },
  host: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hostAvatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  follow: { minHeight: 44, paddingHorizontal: 16, borderRadius: Radius.button, borderWidth: 1, justifyContent: 'center' },
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, padding: 12, gap: 5, borderRadius: 16, borderWidth: 1, minHeight: 104 },
  fact: { flexDirection: 'row', gap: 12, padding: 16, borderRadius: Radius.card, borderWidth: 1.5 },
  factBadge: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  datesHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18, minHeight: 64 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  crew: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed' },
  crewIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, minHeight: 64 },
  rowIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  wall: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18, borderRadius: Radius.card, borderWidth: 1, minHeight: 64 },
  bar: { position: 'absolute', start: 0, end: 0, bottom: 0, flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 12, borderTopWidth: 1 },
});
