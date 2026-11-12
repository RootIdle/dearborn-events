/**
 * Circle: you and your friends. Three sections, each doing one thing:
 *   Feed     what your friends are up to (going, check-ins, plans, stamps, posts and Moments), with a box at the
 *            top to share something. Only friends see what you post; Moments disappear after 24 hours.
 *   Plans    crew plans you started or were invited to.
 *   Friends  requests to answer, finding people by username, your friends.
 * With no friends yet, the feed explains how Circle works in three steps. It reloads whenever you come back to it.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PersonAvatar, PersonRow } from '@/components/person-row';
import { PlansList } from '@/components/plans-list';
import { FeedCard } from '@/components/post-card';
import { Text } from '@/components/themed-text';
import { Button, Card, Skeleton, StateMessage } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t } from '@/i18n';
import { getEventsByIds, isPast } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { blockUser, getCircleFeed, getMyPeople, removeFriend, type Person } from '@/lib/social';
import { useTheme } from '@/lib/theme';

type Section = 'feed' | 'plans' | 'friends';

export default function CircleTab() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const [section, setSection] = useState<Section>(tab === 'plans' ? 'plans' : tab === 'requests' ? 'friends' : 'feed');
  const { data, loading, refreshing, refresh } = useAsync(async () => {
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
      refresh();
    }, [refresh]),
  );

  const friends = data?.people.friends ?? [];
  const incoming = data?.people.incoming ?? [];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: p.bg }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingTop: insets.top + Spacing.two, paddingBottom: Spacing.six, gap: 16 }}
      refreshControl={user ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.muted} /> : undefined}>
      <View style={{ paddingHorizontal: Spacing.gutter, gap: 4 }}>
        <Text variant="display" accessibilityRole="header">
          {t('circle.title')}
        </Text>
        <Text variant="body" color="muted">
          {t('circle.tagline')}
        </Text>
      </View>

      {!user ? (
        <View style={{ paddingHorizontal: Spacing.gutter, gap: 16 }}>
          <HowItWorks />
          <Button label={t('me.signIn')} onPress={() => router.push('/sign-in')} />
        </View>
      ) : (
        <>
          <View style={[styles.segment, { backgroundColor: p.card, borderColor: p.line }]} accessibilityRole="tablist">
            {(['feed', 'plans', 'friends'] as const).map((k) => (
              <Pressable
                key={k}
                onPress={() => setSection(k)}
                accessibilityRole="tab"
                accessibilityState={{ selected: section === k }}
                style={[styles.segmentItem, section === k && { backgroundColor: p.activeBg }]}>
                <Text variant="smallStrong" style={{ color: section === k ? p.activeText : p.muted }}>
                  {t(`circle.sections.${k}`)}
                </Text>
                {k === 'friends' && incoming.length ? (
                  <View style={[styles.badge, { backgroundColor: p.live }]}>
                    <Text variant="caption" style={{ color: '#FFFFFF', fontWeight: 700, fontSize: 11 }} maxFontSizeMultiplier={1}>
                      {incoming.length}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            ))}
          </View>

          {section === 'plans' ? (
            <PlansList />
          ) : section === 'friends' ? (
            <FriendsSection friends={friends} incoming={incoming} onChanged={refresh} />
          ) : loading && !data ? (
            <View style={{ paddingHorizontal: Spacing.gutter, gap: 12 }}>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} height={150} radius={Radius.card} />
              ))}
            </View>
          ) : (
            <View style={{ paddingHorizontal: Spacing.gutter, gap: 12 }}>
              <Composer name={profile?.username ? `@${profile.username}` : (user.email ?? '')} avatar={profile?.avatar_url ?? null} />
              {incoming.length ? (
                <Pressable onPress={() => setSection('friends')} accessibilityRole="button" style={[styles.notice, { backgroundColor: p.card, borderColor: p.accent }]}>
                  <SymbolView name="person.badge.plus" tintColor={p.accentText} size={18} />
                  <Text variant="smallStrong" style={{ flex: 1 }}>
                    {t('circle.requestsWaiting', { count: incoming.length })}
                  </Text>
                  <SymbolView name="chevron.forward" tintColor={p.muted} size={13} />
                </Pressable>
              ) : null}
              {!friends.length ? <HowItWorks /> : null}
              {data?.feed.length ? (
                data.feed.map((item, i) => <FeedCard key={`${item.kind}-${item.ref ?? item.event_id}-${item.person.id}-${i}`} item={item} events={data.events} onChanged={refresh} />)
              ) : friends.length ? (
                <StateMessage title={t('circle.quiet')} body={t('circle.quietSub')} icon="bubble.left.and.bubble.right" />
              ) : null}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

/** "Share something with your friends": text, or a photo (a Moment, 24 hours). */
function Composer({ name, avatar }: { name: string; avatar: string | null }) {
  const p = useTheme();
  return (
    <View style={[styles.composer, { backgroundColor: p.card, borderColor: p.line }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <PersonAvatar person={{ name, avatar_url: avatar }} />
        <Pressable onPress={() => router.push('/compose')} accessibilityRole="button" style={[styles.composeField, { backgroundColor: p.chip }]}>
          <Text variant="body" color="muted" numberOfLines={1}>
            {t('circle.composePrompt')}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => router.push({ pathname: '/compose', params: { moment: '1' } })}
          accessibilityRole="button"
          accessibilityLabel={t('circle.addMoment')}
          style={[styles.photoBtn, { backgroundColor: p.accent }]}>
          <SymbolView name="camera.fill" tintColor={p.onAccent} size={18} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <SymbolView name="lock.fill" tintColor={p.muted} size={11} />
        <Text variant="caption" color="muted">
          {t('circle.audience')}
        </Text>
      </View>
    </View>
  );
}

/** The three steps, for anyone without friends yet. */
function HowItWorks() {
  const p = useTheme();
  const steps: { icon: SFSymbol; title: string; body: string }[] = [
    { icon: 'person.badge.plus', title: t('circle.how1'), body: t('circle.how1Sub') },
    { icon: 'eye', title: t('circle.how2'), body: t('circle.how2Sub') },
    { icon: 'person.3.fill', title: t('circle.how3'), body: t('circle.how3Sub') },
  ];
  return (
    <Card style={{ gap: 16 }}>
      <Text variant="section">{t('circle.howTitle')}</Text>
      {steps.map((s, i) => (
        <View key={s.title} style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
          <View style={[styles.stepIcon, { backgroundColor: p.accent }]}>
            <SymbolView name={s.icon} tintColor={p.onAccent} size={17} />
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
    </Card>
  );
}

function FriendsSection({ friends, incoming, onChanged }: { friends: Person[]; incoming: Person[]; onChanged: () => void }) {
  const manage = (f: Person) =>
    Alert.alert(f.name, undefined, [
      { text: t('circle.remove'), onPress: () => void removeFriend(f.id).then(onChanged) },
      { text: t('circle.block'), style: 'destructive', onPress: () => void blockUser(f.id).then(onChanged) },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  return (
    <View style={{ paddingHorizontal: Spacing.gutter, gap: 10 }}>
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
        friends.map((f) => <PersonRow key={f.id} person={f} onPress={() => manage(f)} right={<Text variant="caption" color="muted">···</Text>} />)
      ) : (
        <Text variant="small" color="muted">
          {t('home.circleEmpty')}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  segment: { flexDirection: 'row', padding: 4, borderRadius: 16, borderWidth: 1, marginHorizontal: Spacing.gutter },
  segmentItem: { flex: 1, minHeight: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  badge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  composer: { borderRadius: Radius.card, borderWidth: 1, padding: 14, gap: 10 },
  composeField: { flex: 1, minHeight: 44, borderRadius: 22, justifyContent: 'center', paddingHorizontal: 16 },
  photoBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: Radius.card, borderWidth: 1.5 },
  stepIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
