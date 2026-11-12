/**
 * Circle (docs/v2-spec 03, Circle.dc.html): friends' activity (going, check-ins, plans, stamps, posts) and
 * Moments (photos from events, gone after 24 hours). Each card has one action; Report, Mute and Block are in
 * the overflow menu. Friend requests show on top.
 */
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PersonRow } from '@/components/person-row';
import { PlansList } from '@/components/plans-list';
import { FeedCard } from '@/components/post-card';
import { Text } from '@/components/themed-text';
import { Button, Card, IconButton, Skeleton, StateMessage } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { hScrollStyles, t } from '@/i18n';
import { getEventsByIds, isPast } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { getCircleFeed, getMyPeople, momentUrl } from '@/lib/social';
import { useTheme } from '@/lib/theme';

export default function CircleTab() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { data, loading, refreshing, refresh } = useAsync(async () => {
    const [feed, people] = await Promise.all([getCircleFeed(), getMyPeople()]);
    const events = await getEventsByIds([...new Set(feed.map((f) => f.event_id).filter(Boolean) as string[])]);
    const byId = new Map(events.map((e) => [e.id, e]));
    // "Going to" an event that has already happened isn't news; leave those out.
    const live = feed.filter((f) => !(f.kind === 'going' && f.event_id && (!byId.get(f.event_id) || isPast(byId.get(f.event_id)!))));
    return { feed: live, people, events: byId };
  }, [user?.id ?? null]);
  const moments = (data?.feed ?? []).filter((f) => f.kind === 'moment');
  const [section, setSection] = useState<'feed' | 'plans'>(tab === 'plans' ? 'plans' : 'feed');

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: p.bg }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingTop: insets.top + Spacing.two, paddingBottom: Spacing.six, gap: 16 }}
      refreshControl={user ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.muted} /> : undefined}>
      <View style={styles.head}>
        <Text variant="display" accessibilityRole="header">
          {t('circle.title')}
        </Text>
        {user ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <IconButton icon="square.and.pencil" label={t('circle.newPost')} onPress={() => router.push('/compose')} />
            <IconButton icon="person.badge.plus" label={t('circle.findFriends')} onPress={() => router.push('/friends')} />
          </View>
        ) : null}
      </View>

      {user ? (
        <View style={[styles.segment, { backgroundColor: p.card, borderColor: p.line }]} accessibilityRole="tablist">
          {(['feed', 'plans'] as const).map((k) => (
            <Pressable key={k} onPress={() => setSection(k)} accessibilityRole="tab" accessibilityState={{ selected: section === k }} style={[styles.segmentItem, section === k && { backgroundColor: p.activeBg }]}>
              <Text variant="smallStrong" style={{ color: section === k ? p.activeText : p.muted }}>
                {t(`nav.${k}`)}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {user && section === 'plans' ? (
        <PlansList />
      ) : !user ? (
        <Card style={{ marginHorizontal: Spacing.gutter, gap: 12 }}>
          <Text variant="headline">{t('me.signInTitle')}</Text>
          <Text variant="small" color="muted">
            {t('me.signInSub')}
          </Text>
          <Button label={t('me.signIn')} onPress={() => router.push('/sign-in')} />
        </Card>
      ) : loading && !data ? (
        <View style={{ paddingHorizontal: Spacing.gutter, gap: 12 }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={150} radius={Radius.card} />
          ))}
        </View>
      ) : (
        <>
          {/* Moments */}
          <View style={{ gap: 6 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={hScrollStyles().scroller} contentContainerStyle={styles.moments}>
              <View style={hScrollStyles().item}>
                <Pressable onPress={() => router.push({ pathname: '/compose', params: { moment: '1' } })} accessibilityRole="button" accessibilityLabel={t('circle.newPost')} style={styles.momentItem}>
                  <View style={[styles.momentRing, { borderColor: p.line2, borderStyle: 'dashed' }]}>
                    <SymbolView name="plus" tintColor={p.muted} size={22} />
                  </View>
                  <Text variant="caption" color="muted" numberOfLines={1}>
                    {t('me.you')}
                  </Text>
                </Pressable>
              </View>
              {moments.map((m) => (
                <View key={m.ref!} style={hScrollStyles().item}>
                  <Pressable onPress={() => router.push({ pathname: '/posts/[id]', params: { id: m.ref! } })} accessibilityRole="button" accessibilityLabel={m.person.name} style={styles.momentItem}>
                    <View style={[styles.momentRing, { borderColor: p.accent }]}>
                      {m.extra?.media_path ? <Image source={momentUrl(m.extra.media_path)} style={styles.momentImg} contentFit="cover" /> : null}
                    </View>
                    <Text variant="caption" numberOfLines={1} style={{ maxWidth: 72 }}>
                      {m.person.name}
                    </Text>
                  </Pressable>
                </View>
              ))}
            </ScrollView>
            <Text variant="caption" color="muted" style={{ paddingHorizontal: Spacing.gutter }}>
              {t('circle.momentHint')}
            </Text>
          </View>

          {data?.people.incoming.length ? (
            <View style={{ paddingHorizontal: Spacing.gutter, gap: 8 }}>
              <Text variant="section">{t('circle.requests')}</Text>
              {data.people.incoming.map((person) => (
                <PersonRow key={person.id} person={{ ...person, relation: 'incoming' }} />
              ))}
            </View>
          ) : null}

          <View style={{ paddingHorizontal: Spacing.gutter, gap: 12 }}>
            {data?.feed.filter((f) => f.kind !== 'moment').length ? (
              data.feed
                .filter((f) => f.kind !== 'moment')
                .map((item, i) => <FeedCard key={`${item.kind}-${item.ref ?? item.event_id}-${item.person.id}-${i}`} item={item} events={data.events} onChanged={refresh} />)
            ) : (
              <StateMessage title={t('circle.empty')} action={t('circle.findFriends')} onAction={() => router.push('/friends')} icon="person.2" />
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.gutter },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 16, borderWidth: 1, marginHorizontal: Spacing.gutter },
  segmentItem: { flex: 1, minHeight: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  moments: { gap: 12, paddingHorizontal: Spacing.gutter },
  momentItem: { alignItems: 'center', gap: 6, width: 72 },
  momentRing: { width: 64, height: 64, borderRadius: 32, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  momentImg: { width: 56, height: 56, borderRadius: 28 },
});
