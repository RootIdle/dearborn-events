/** An event's wall: people with an RSVP only. Pinned posts first; the organizer (or an admin) can pin. */
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PostCard } from '@/components/post-card';
import { Button, Skeleton, StateMessage } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t } from '@/i18n';
import { getWall } from '@/lib/social';
import { useTheme } from '@/lib/theme';

export default function WallScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { data, loading, error, refreshing, refresh, reload } = useAsync(() => getWall(id), [id]);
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
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <Stack.Screen options={{ title: t('ev.wall') }} />
      <ScrollView
        contentContainerStyle={{ padding: Spacing.gutter, gap: 12, paddingBottom: 100 + insets.bottom }}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.muted} />}>
        {loading && !data ? (
          [0, 1].map((i) => <Skeleton key={i} height={120} />)
        ) : error && !data ? (
          <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={refresh} icon="wifi.exclamationmark" />
        ) : !data ? (
          <StateMessage title={t('ev.wallLocked')} icon="lock.fill" />
        ) : data.length ? (
          data.map((post) => <PostCard key={post.id} post={post} onChanged={reload} />)
        ) : (
          <StateMessage title={t('ev.wallEmpty')} icon="bubble.left.and.bubble.right" />
        )}
      </ScrollView>
      {data ? (
        <View style={{ position: 'absolute', start: 0, end: 0, bottom: 0, padding: Spacing.gutter, paddingBottom: insets.bottom + 12, backgroundColor: p.bg, borderTopWidth: 1, borderTopColor: p.line }}>
          <Button label={t('circle.newPost')} icon="square.and.pencil" onPress={() => router.push({ pathname: '/compose', params: { event: id } })} />
        </View>
      ) : null}
    </View>
  );
}
