/**
 * Circle: you and your friends, laid out like a social feed.
 *   Header     title, find friends, new post
 *   Tabs       Feed, Plans, Friends (with a count when requests are waiting)
 *   Feed       "What's on your mind?" with Photo / Plan / Friends shortcuts, Moments as story cards (photos that
 *              disappear after 24 hours), then friends' posts and activity, edge to edge.
 * Only friends see what you post. With no friends yet, the feed shows how Circle works. Reloads on return.
 */
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PersonAvatar, PersonRow } from '@/components/person-row';
import { PlansList } from '@/components/plans-list';
import { FeedCard } from '@/components/post-card';
import { Text } from '@/components/themed-text';
import { Button, IconButton, Skeleton, StateMessage } from '@/components/ui';
import { Radius, Spacing, Swatch } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { hScrollStyles, t } from '@/i18n';
import { getEventsByIds, isPast } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { attempt } from '@/lib/failure';
import { blockUser, getCircleFeed, getMyPeople, momentUrl, removeFriend, type FeedItem, type Person } from '@/lib/social';
import { useTheme } from '@/lib/theme';

type Section = 'feed' | 'plans' | 'friends';

const HOW_KEY = 'circle.how.dismissed';

export default function CircleTab() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const [section, setSection] = useState<Section>(tab === 'plans' ? 'plans' : tab === 'requests' ? 'friends' : 'feed');
  const { data, loading, error, refreshing, refresh, reload } = useAsync(async () => {
    const [feed, people] = await Promise.all([getCircleFeed(), getMyPeople()]);
    const events = await getEventsByIds([...new Set(feed.map((f) => f.event_id).filter(Boolean) as string[])]);
    const byId = new Map(events.map((e) => [e.id, e]));
    // "Going to" an event that has already happened isn't news; leave those out.
    const live = feed.filter((f) => !(f.kind === 'going' && f.event_id && (!byId.get(f.event_id) || isPast(byId.get(f.event_id)!))));
    return { feed: live, people, events: byId };
  }, [user?.id ?? null]);

  // Back from posting (or anywhere): show what's new without a pull.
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
  const [howHidden, setHowHidden] = useState(true);
  useEffect(() => {
    AsyncStorage.getItem(HOW_KEY)
      .then((v) => setHowHidden(v === '1'))
      .catch(() => setHowHidden(false));
  }, []);
  const hideHow = () => {
    setHowHidden(true);
    AsyncStorage.setItem(HOW_KEY, '1').catch(() => {});
  };

  const friends = data?.people.friends ?? [];
  const incoming = data?.people.incoming ?? [];
  const moments = (data?.feed ?? []).filter((f) => f.kind === 'moment');
  const posts = (data?.feed ?? []).filter((f) => f.kind !== 'moment');
  const me = { name: profile?.username ? `@${profile.username}` : (user?.email ?? ''), avatar_url: profile?.avatar_url ?? null };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: p.bg }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingTop: insets.top + Spacing.two, paddingBottom: Spacing.six }}
      refreshControl={user ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.muted} /> : undefined}>
      <View style={[styles.top, { backgroundColor: p.card }]}>
        <View style={styles.titleRow}>
          <Text variant="title" accessibilityRole="header">
            {t('circle.title')}
          </Text>
          {user ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <IconButton icon="magnifyingglass" label={t('circle.findFriends')} tone="card" onPress={() => router.push('/friends')} />
              <IconButton icon="plus" label={t('circle.newPost')} tone="card" onPress={() => router.push('/compose')} />
            </View>
          ) : null}
        </View>
        {user ? (
          <View style={[styles.tabs, { borderBottomColor: p.line }]} accessibilityRole="tablist">
            {(['feed', 'plans', 'friends'] as const).map((k) => (
              <Pressable key={k} onPress={() => setSection(k)} accessibilityRole="tab" accessibilityState={{ selected: section === k }} style={styles.tab}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text variant="bodyStrong" style={{ color: section === k ? p.accentText : p.muted }}>
                    {t(`circle.sections.${k}`)}
                  </Text>
                  {k === 'friends' && incoming.length ? (
                    <View style={[styles.badge, { backgroundColor: p.live }]}>
                      <Text variant="caption" style={{ color: '#FFFFFF', fontWeight: 700, fontSize: 11 }} maxFontSizeMultiplier={1}>
                        {incoming.length}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <View style={[styles.underline, { backgroundColor: section === k ? p.accentText : 'transparent' }]} />
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

      {!user ? (
        <View style={{ padding: Spacing.gutter, gap: 16 }}>
          <HowItWorks />
          <Button label={t('me.signIn')} onPress={() => router.push('/sign-in')} />
        </View>
      ) : section === 'plans' ? (
        <View style={{ paddingTop: 16 }}>
          <PlansList />
        </View>
      ) : section === 'friends' ? (
        <FriendsSection friends={friends} incoming={incoming} onChanged={reload} />
      ) : (
        <View style={{ gap: 8, paddingTop: 8 }}>
          <Composer me={me} />
          <Stories me={me} moments={moments} />
          {incoming.length ? (
            <Pressable onPress={() => setSection('friends')} accessibilityRole="button" style={[styles.requests, { backgroundColor: p.card }]}>
              <View style={[styles.reqIcon, { backgroundColor: p.accent }]}>
                <SymbolView name="person.badge.plus" tintColor={p.onAccent} size={18} />
              </View>
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {t('circle.requestsWaiting', { count: incoming.length })}
              </Text>
              <SymbolView name="chevron.forward" tintColor={p.muted} size={13} />
            </Pressable>
          ) : null}
          {loading && !data ? (
            [0, 1].map((i) => <Skeleton key={i} height={260} radius={0} />)
          ) : error && !data ? (
            <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={refresh} icon="wifi.exclamationmark" />
          ) : (
            <>
              {!friends.length && !howHidden ? (
                <View style={{ paddingHorizontal: Spacing.gutter, paddingTop: 8 }}>
                  <HowItWorks onDismiss={hideHow} />
                </View>
              ) : null}
              {posts.map((item, i) => (
                <FeedCard key={`${item.kind}-${item.ref ?? item.event_id}-${item.person.id}-${i}`} item={item} events={data!.events} onChanged={reload} />
              ))}
              {friends.length && !posts.length ? <StateMessage title={t('circle.quiet')} body={t('circle.quietSub')} icon="bubble.left.and.bubble.right" /> : null}
            </>
          )}
        </View>
      )}
    </ScrollView>
  );
}

/** "What's on your mind?" and shortcuts: Photo (a Moment), Plan, Friends. */
function Composer({ me }: { me: Pick<Person, 'name' | 'avatar_url'> }) {
  const p = useTheme();
  const shortcuts: { icon: SFSymbol; color: string; label: string; go: () => void }[] = [
    { icon: 'photo.on.rectangle.angled', color: Swatch.greenIcon, label: t('circle.photo'), go: () => router.push({ pathname: '/compose', params: { moment: '1' } }) },
    { icon: 'person.3.fill', color: Swatch.blue, label: t('circle.plan'), go: () => router.push('/plans/new') },
    { icon: 'person.badge.plus', color: Swatch.orangeIcon, label: t('circle.sections.friends'), go: () => router.push('/friends') },
  ];
  return (
    <View style={{ backgroundColor: p.card, paddingTop: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 }}>
        <PersonAvatar person={me} size={42} />
        <Pressable onPress={() => router.push('/compose')} accessibilityRole="button" style={[styles.mind, { borderColor: p.line2 }]}>
          <Text variant="body" color="muted" numberOfLines={1}>
            {t('circle.mind')}
          </Text>
        </Pressable>
      </View>
      <View style={[styles.shortcuts, { borderTopColor: p.line }]}>
        {shortcuts.map((s) => (
          <Pressable key={s.label} onPress={s.go} accessibilityRole="button" style={({ pressed }) => [styles.shortcut, pressed && { backgroundColor: p.chip }]}>
            <SymbolView name={s.icon} tintColor={s.color} size={19} />
            <Text variant="smallStrong" color="soft" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
              {s.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Moments as story cards: yours first (add one), then friends'. */
function Stories({ me, moments }: { me: Pick<Person, 'name' | 'avatar_url'>; moments: FeedItem[] }) {
  const p = useTheme();
  return (
    <View style={{ backgroundColor: p.card, paddingVertical: 12, gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16 }}>
        <Text variant="bodyStrong">{t('circle.moments')}</Text>
        <Text variant="caption" color="muted">
          {t('circle.momentsSub')}
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={hScrollStyles().scroller} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
        <View style={hScrollStyles().item}>
          <Pressable onPress={() => router.push({ pathname: '/compose', params: { moment: '1' } })} accessibilityRole="button" accessibilityLabel={t('circle.addMoment')} style={[styles.story, { backgroundColor: p.chip, borderColor: p.line }]}>
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <PersonAvatar person={me} size={56} />
            </View>
            <View style={[styles.storyAdd, { backgroundColor: p.accent, borderColor: p.card }]}>
              <SymbolView name="plus" tintColor={p.onAccent} size={16} />
            </View>
            <Text variant="caption" style={{ textAlign: 'center', fontWeight: 700, paddingBottom: 10, paddingTop: 16 }} numberOfLines={2}>
              {t('circle.addMoment')}
            </Text>
          </Pressable>
        </View>
        {moments.map((m) => (
          <View key={m.ref!} style={hScrollStyles().item}>
            <Pressable onPress={() => router.push({ pathname: '/posts/[id]', params: { id: m.ref! } })} accessibilityRole="button" accessibilityLabel={`${m.person.name}, ${t('circle.moments')}`} style={[styles.story, { backgroundColor: p.chip }]}>
              {m.extra?.media_path ? <Image source={momentUrl(m.extra.media_path)} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
              <View style={styles.storyShade} />
              <View style={[styles.storyRing, { borderColor: p.accent }]}>
                <PersonAvatar person={m.person} size={34} />
              </View>
              <Text variant="caption" style={styles.storyName} numberOfLines={2}>
                {m.person.name}
              </Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

/** The three steps, for anyone without friends yet. */
function HowItWorks({ onDismiss }: { onDismiss?: () => void }) {
  const p = useTheme();
  const steps: { icon: SFSymbol; title: string; body: string }[] = [
    { icon: 'person.badge.plus', title: t('circle.how1'), body: t('circle.how1Sub') },
    { icon: 'eye', title: t('circle.how2'), body: t('circle.how2Sub') },
    { icon: 'person.3.fill', title: t('circle.how3'), body: t('circle.how3Sub') },
  ];
  return (
    <View style={[styles.how, { backgroundColor: p.card, borderColor: p.line }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="section">{t('circle.howTitle')}</Text>
        {onDismiss ? <IconButton icon="xmark" label={t('circle.dismiss')} tone="plain" size={36} onPress={onDismiss} /> : null}
      </View>
      {steps.map((s, i) => (
        <View key={s.title} style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
          <View style={[styles.stepIcon, { backgroundColor: p.chip }]}>
            <SymbolView name={s.icon} tintColor={p.accentText} size={17} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong">
              {i + 1}. {s.title}
            </Text>
            <Text variant="small" color="muted">
              {s.body}
            </Text>
          </View>
        </View>
      ))}
      <Button label={t('circle.findFriends')} icon="magnifyingglass" variant="inverse" onPress={() => router.push('/friends')} />
      {onDismiss ? (
        <Pressable onPress={onDismiss} accessibilityRole="button" style={{ alignSelf: 'center', minHeight: 36, justifyContent: 'center' }}>
          <Text variant="smallStrong" color="muted">
            {t('circle.dismiss')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function FriendsSection({ friends, incoming, onChanged }: { friends: Person[]; incoming: Person[]; onChanged: () => void }) {
  const manage = (f: Person) =>
    Alert.alert(f.name, undefined, [
      { text: t('circle.remove'), onPress: () => void attempt(removeFriend(f.id)).then(onChanged) },
      { text: t('circle.block'), style: 'destructive', onPress: () => void attempt(blockUser(f.id)).then(onChanged) },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  return (
    <View style={{ padding: Spacing.gutter, gap: 10 }}>
      <Button label={t('circle.findFriends')} icon="magnifyingglass" onPress={() => router.push('/friends')} />
      {incoming.length ? (
        <>
          <Text variant="section" style={{ marginTop: 8 }}>
            {t('circle.requests')}
          </Text>
          {incoming.map((person) => (
            <PersonRow key={person.id} person={{ ...person, relation: 'incoming' }} />
          ))}
        </>
      ) : null}
      <Text variant="section" style={{ marginTop: 8 }}>
        {t('circle.friendsCount', { count: friends.length })}
      </Text>
      {friends.length ? (
        friends.map((f) => <PersonRow key={f.id} person={f} right={<IconButton icon="ellipsis" label={t('social.moreFor', { name: f.name })} tone="plain" onPress={() => manage(f)} />} />)
      ) : (
        <Text variant="small" color="muted">
          {t('home.circleEmpty')}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: 16, paddingTop: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 8 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1 },
  tab: { flex: 1, alignItems: 'center', paddingTop: 10, gap: 10 },
  underline: { height: 3, alignSelf: 'stretch', borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  badge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  mind: { flex: 1, minHeight: 42, borderRadius: 21, borderWidth: 1, justifyContent: 'center', paddingHorizontal: 16 },
  shortcuts: { flexDirection: 'row', marginTop: 12, marginHorizontal: 8, borderTopWidth: 1, paddingVertical: 4 },
  shortcut: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, borderRadius: 8 },
  story: { width: 108, height: 184, borderRadius: 14, overflow: 'hidden', borderWidth: 0 },
  storyAdd: { position: 'absolute', alignSelf: 'center', bottom: 44, width: 32, height: 32, borderRadius: 16, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  storyShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(11,16,32,0.5)' },
  storyRing: { position: 'absolute', top: 8, start: 8, borderWidth: 3, borderRadius: 22, padding: 1 },
  storyName: { position: 'absolute', start: 8, end: 8, bottom: 8, color: '#FFFFFF', fontWeight: 700 },
  requests: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  reqIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  how: { borderRadius: Radius.card, borderWidth: 1, padding: 20, gap: 16 },
  stepIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
