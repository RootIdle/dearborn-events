/**
 * Me / Passport: passport card (level, events, places, monthly streak, progress, Check in), place and limited
 * stamps, the Dearborn leaderboard, upcoming RSVPs, and Settings.
 * Every number is real; with no check-ins yet they read 0.
 */
import { Image } from 'expo-image';
import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventRow } from '@/components/event-card';
import { PersonAvatar } from '@/components/person-row';
import { Text } from '@/components/themed-text';
import { Button, Card, IconButton, Skeleton, StateMessage } from '@/components/ui';
import { Radius, Spacing, TAB_BAR_SPACE } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { getLang, t } from '@/i18n';
import { getEventsByIds, getSavedEvents } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useSaved } from '@/lib/saved';
import { useUnreadActivity } from '@/lib/activity-feed';
import { getPassport, levelOf, type Passport, type Stamp } from '@/lib/social';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';

export default function MeScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { version } = useSaved();
  // Notifications live here now (the Home header is just the name and the weather).
  const unread = useUnreadActivity();
  const { data, loading, error, refreshing, refresh, reload } = useAsync(async () => {
    if (!user) return null;
    const [passport, saved, host] = await Promise.all([getPassport(), getSavedEvents(), supabase.rpc('my_host_events')]);
    const hostIds = ((host.data ?? []) as string[]).map((x) => (typeof x === 'string' ? x : (x as { my_host_events: string }).my_host_events));
    const hostEvents = await getEventsByIds(hostIds);
    const now = Date.now();
    const upcoming = saved.filter((e) => e.date_status === 'tba' || new Date(e.ends_at ?? e.starts_at).getTime() > now);
    return { passport, upcoming, hostEvents };
  }, [user?.id ?? null, version]);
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

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: p.bg }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingTop: insets.top + Spacing.two, paddingHorizontal: Spacing.gutter, paddingBottom: insets.bottom + TAB_BAR_SPACE, gap: 24 }}
      refreshControl={user ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.muted} /> : undefined}>
      <View style={styles.top}>
        <Text variant="eyebrow" color="muted">
          {t('me.passport').toLocaleUpperCase()}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {user ? <IconButton icon="bell" label={unread > 0 ? t('home.notificationsNew') : t('home.notifications')} badge={unread > 0} size={48} iconSize={22} onPress={() => router.push('/activity')} /> : null}
          <IconButton icon="gearshape.fill" label={t('me.settings')} size={48} iconSize={26} onPress={() => router.push('/settings')} />
        </View>
      </View>

      {!user ? (
        <Card style={{ gap: 12 }}>
          <Text variant="headline">{t('me.signInTitle')}</Text>
          <Text variant="small" color="muted">
            {t('me.signInSub')}
          </Text>
          <Button label={t('me.signIn')} onPress={() => router.push('/sign-in')} />
        </Card>
      ) : loading && !data ? (
        <Skeleton height={230} radius={Radius.xl} />
      ) : error && !data ? (
        <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={refresh} icon="wifi.exclamationmark" />
      ) : (
        <PassportCard passport={data?.passport ?? null} name={profile?.username ? `@${profile.username}` : ''} avatar={profile?.avatar_url ?? null} />
      )}

      {user && data?.hostEvents.length ? (
        <View style={{ gap: 12 }}>
          <Text variant="section">{t('me.host')}</Text>
          {data.hostEvents.map((e) => (
            <EventRow key={e.id} event={e} actions={[{ name: 'host', label: t('me.host'), run: () => router.push({ pathname: '/host/[id]', params: { id: e.id } }) }]} right={<Button label={t('me.host')} variant="inverse" onPress={() => router.push({ pathname: '/host/[id]', params: { id: e.id } })} style={{ minHeight: 44, paddingHorizontal: 12 }} />} />
          ))}
        </View>
      ) : null}

      {user ? (
        <View style={{ gap: 12 }}>
          <Text variant="section">{t('me.upcoming')}</Text>
          {data?.upcoming.length ? (
            data.upcoming.map((e) => <EventRow key={e.id} event={e} right={e.rsvp === 'interested' ? <Text variant="caption" color="muted">{t('me.interested')}</Text> : null} />)
          ) : loading ? (
            <Skeleton height={84} radius={Radius.card} />
          ) : (
            <StateMessage title={t('me.upcomingEmpty')} icon="calendar" />
          )}
        </View>
      ) : null}

      {user && data?.passport ? <Stamps stamps={data.passport.stamps} /> : null}
      {user && data?.passport ? <Leaderboard passport={data.passport} /> : null}
    </ScrollView>
  );
}

function PassportCard({ passport, name, avatar }: { passport: Passport | null; name: string; avatar: string | null }) {
  const p = useTheme();
  const events = passport?.events ?? 0;
  const lv = levelOf(events + (passport?.place_visits ?? 0));
  return (
    <View style={[styles.passport, { backgroundColor: p.accent }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Pressable onPress={() => router.push('/edit-profile')} accessibilityRole="button" accessibilityLabel={t('me.editProfile')} style={[styles.bigAvatar, { backgroundColor: p.ink }]}>
          {avatar ? (
            <Image source={avatar} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <Text variant="title" style={{ color: p.accent }} maxFontSizeMultiplier={1}>
              {name.replace(/^@/, '').charAt(0).toUpperCase()}
            </Text>
          )}
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text variant="headline" style={{ color: p.ink }} numberOfLines={1}>
            {name}
          </Text>
          <Text variant="smallStrong" style={{ color: p.ink }}>
            {t('me.level', { n: lv.level })} · {t(`levels.${lv.key}`)}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Stat value={String(events)} label={t('me.events')} />
        <Stat value={`${passport?.places ?? 0}/${passport?.places_total ?? 0}`} label={t('me.places')} />
        <Stat value={t('streak.months', { count: passport?.streak_months ?? 0 })} label={t('me.streak')} />
      </View>
      {lv.next ? (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text variant="caption" style={{ color: p.ink, fontWeight: 700 }}>
              {t('me.nextLevel', { name: t(`levels.${lv.next}`) })}
            </Text>
            <Text variant="caption" style={{ color: p.ink, fontWeight: 700 }}>
              {t('me.toGo', { count: lv.toGo })}
            </Text>
          </View>
          <View style={[styles.track, { backgroundColor: 'rgba(11,16,32,0.18)' }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(lv.progress * 100) }}>
            <View style={{ width: `${Math.round(lv.progress * 100)}%`, height: '100%', backgroundColor: p.ink, borderRadius: 4 }} />
          </View>
        </View>
      ) : null}
      <Pressable onPress={() => router.push('/check-in')} accessibilityRole="button" style={({ pressed }) => [styles.checkIn, { backgroundColor: p.ink, opacity: pressed ? 0.85 : 1 }]}>
        <SymbolView name="location.fill" tintColor={p.accent} size={17} />
        <Text variant="bodyStrong" style={{ color: p.accent }}>
          {t('places.checkIn')}
        </Text>
      </Pressable>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const p = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: 'rgba(11,16,32,0.10)' }]}>
      <Text variant="headline" style={{ color: p.ink }} numberOfLines={1} maxFontSizeMultiplier={1.3}>
        {value}
      </Text>
      <Text variant="caption" style={{ color: p.ink, fontSize: 11 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2}>
        {label}
      </Text>
    </View>
  );
}

/** Place stamps (one per place), then awards (seasons, holidays, milestones) in their own section. */
function Stamps({ stamps }: { stamps: Stamp[] }) {
  const places = stamps.filter((s) => s.kind === 'place');
  const awards = stamps.filter((s) => s.kind !== 'place');
  return (
    <>
      <View style={{ gap: 12 }}>
        <View style={{ gap: 4 }}>
          <Text variant="section">{t('me.stamps')}</Text>
          <Text variant="small" color="muted">
            {t('me.checkInToCollect')}
          </Text>
        </View>
        <HowStamps />
        <StampGrid stamps={places} />
      </View>
      {awards.length ? (
        <View style={{ gap: 12 }}>
          <View style={{ gap: 4 }}>
            <Text variant="section">{t('me.awards')}</Text>
            <Text variant="small" color="muted">
              {t('me.awardsSub')}
            </Text>
          </View>
          <StampGrid stamps={awards} />
        </View>
      ) : null}
    </>
  );
}

function StampGrid({ stamps }: { stamps: Stamp[] }) {
  const p = useTheme();
  const ar = getLang() === 'ar';
  return (
      <View style={styles.grid}>
        {stamps.map((s) => {
          const earned = !!s.earned_at;
          return (
            <View
              key={s.code}
              style={[styles.stamp, { backgroundColor: p.card, borderColor: p.line }, !earned && { borderStyle: 'dashed', borderColor: p.line2 }]}
              accessible
              accessibilityLabel={`${ar ? s.name_ar : s.name}. ${earned ? '' : t('me.locked')}`}>
              <View style={[styles.stampDisc, { borderColor: earned ? s.color : p.line2, backgroundColor: earned ? s.color : 'transparent' }]}>
                <Text variant="bodyStrong" style={{ color: earned ? p.ink : p.nav }} maxFontSizeMultiplier={1}>
                  {s.short}
                </Text>
              </View>
              <Text variant="caption" style={{ fontWeight: 700, textAlign: 'center' }} numberOfLines={2}>
                {ar ? s.name_ar : s.name}
              </Text>
              <Text variant="caption" color="muted" style={{ fontSize: 11, textAlign: 'center' }} numberOfLines={1}>
                {s.kind === 'place' ? (earned ? t('me.visits', { count: s.visits ?? 0 }) : t('me.locked')) : s.limited ? t('me.limited') : earned ? t('me.earned') : t('me.locked')}
              </Text>
            </View>
          );
        })}
      </View>
  );
}

/** This month across Dearborn: the top 10, with you highlighted, and your place if you're further down. */
function Leaderboard({ passport }: { passport: Passport }) {
  const p = useTheme();
  const rows = passport.leaderboard;
  const inTop = rows.some((r) => r.me);
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Text variant="section">{t('me.leaderboard')}</Text>
        <Text variant="caption" color="muted">
          {t('me.boardSub')}
        </Text>
      </View>
      {rows.map((r) => (
        <View key={r.id} style={[styles.lbRow, r.me && { backgroundColor: p.chip }]}>
          <Text variant="bodyStrong" color={r.place && r.place <= 3 ? 'accentText' : 'muted'} style={{ width: 28 }}>
            {r.place ?? ''}
          </Text>
          <PersonAvatar person={r} size={30} />
          <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
            {r.me ? t('me.you') : r.name}
          </Text>
          {r.friend ? <SymbolView name="person.2.fill" tintColor={p.teal} size={13} /> : null}
          <Text variant="smallStrong">{t('me.pts', { n: r.pts })}</Text>
        </View>
      ))}
      {!rows.length ? (
        <Text variant="small" color="muted">
          {t('me.boardEmpty')}
        </Text>
      ) : null}
      {passport.opted_out ? (
        <Text variant="caption" color="muted">
          {t('me.optedOut')}
        </Text>
      ) : !inTop && (rows.length > 0 || !!passport.my_place) ? (
        <View style={[styles.lbRow, { backgroundColor: p.chip }]}>
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            {passport.my_place ? t('me.yourPlace', { n: passport.my_place }) : t('me.notRanked')}
          </Text>
          {passport.my_place ? <Text variant="smallStrong">{t('me.pts', { n: passport.my_pts ?? 0 })}</Text> : null}
        </View>
      ) : null}
    </Card>
  );
}

/** Three steps on how stamps are collected, and a line on what happens with location. Folds away. */
function HowStamps() {
  const p = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.how, { backgroundColor: p.card, borderColor: p.line }]}>
      <Pressable onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.howHead}>
        <SymbolView name="questionmark.circle.fill" tintColor={p.accentText} size={20} />
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {t('me.howStamps')}
        </Text>
        <SymbolView name={open ? 'chevron.up' : 'chevron.down'} tintColor={p.muted} size={13} />
      </Pressable>
      {open ? (
        <View style={{ gap: 10, paddingHorizontal: 16, paddingBottom: 16 }}>
          {[t('me.how1'), t('me.how2'), t('me.how3')].map((line, i) => (
            <View key={line} style={{ flexDirection: 'row', gap: 10 }}>
              <View style={[styles.howNum, { backgroundColor: p.accent }]}>
                <Text variant="caption" style={{ color: p.onAccent, fontWeight: 700 }} maxFontSizeMultiplier={1}>
                  {i + 1}
                </Text>
              </View>
              <Text variant="small" style={{ flex: 1 }}>
                {line}
              </Text>
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <SymbolView name="lock.fill" tintColor={p.muted} size={12} />
            <Text variant="caption" color="muted" style={{ flex: 1 }}>
              {t('me.howPrivacy')}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  passport: { borderRadius: Radius.xl, padding: 20, gap: 16 },
  bigAvatar: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  stat: { flex: 1, borderRadius: 14, padding: 10, gap: 2 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  checkIn: { minHeight: 48, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  stamp: { width: '31.3%', flexGrow: 1, alignItems: 'center', gap: 6, paddingVertical: 14, paddingHorizontal: 6, borderRadius: Radius.card, borderWidth: 1 },
  stampDisc: { width: 52, height: 52, borderRadius: 26, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  how: { borderRadius: Radius.card, borderWidth: 1 },
  howHead: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, minHeight: 52 },
  howNum: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  lbRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, minHeight: 48, borderRadius: 14 },
});
