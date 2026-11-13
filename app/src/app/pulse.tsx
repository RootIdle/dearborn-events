/** All live Pulse tips: for one event (?event=<id>, from its page) or all of Dearborn (Circle's See all). */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TipCard } from '@/components/pulse-card';
import { Text } from '@/components/themed-text';
import { Skeleton, StateMessage } from '@/components/ui';
import { CircleTokens } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useCircleColors } from '@/lib/circle-theme';
import { getPulse } from '@/lib/pulse';

const T = CircleTokens;

export default function PulseScreen() {
  const { event } = useLocalSearchParams<{ event?: string }>();
  const c = useCircleColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { data, loading, error, refreshing, refresh } = useAsync(() => getPulse(event ?? null, 50), [event ?? null]);
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Stack.Screen options={{ title: event && data?.[0]?.place ? t('cir.pulseAt', { place: data[0].place }) : t('cir.pulseAll') }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: T.space.s4, gap: T.space.s4, paddingBottom: insets.bottom + 100 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.inkMuted} />}>
        <Text style={[T.type.caption, { color: c.inkMuted }]}>{t('cir.pulseAllSub')}</Text>
        {loading && !data ? (
          [0, 1, 2].map((i) => <Skeleton key={i} height={150} radius={T.radius.md} />)
        ) : error && !data ? (
          <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={refresh} icon="wifi.exclamationmark" />
        ) : data?.length ? (
          data.map((tip, i) => <TipCard key={tip.id} tip={tip} top={i === 0} showPlace={!event} />)
        ) : (
          <Text style={[T.type.body, { color: c.inkMuted }]}>{t('cir.pulseEmpty')}</Text>
        )}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12, backgroundColor: c.surface, borderTopColor: c.tint }]}>
        <Pressable
          onPress={() => (user ? router.push({ pathname: '/tip', params: event ? { event } : {} }) : router.push('/sign-in'))}
          accessibilityRole="button"
          style={({ pressed }) => [styles.post, { backgroundColor: c.teal, opacity: pressed ? 0.85 : 1 }]}>
          <Text style={[T.type.body, { color: c.onBrand, fontWeight: 600 }]}>{t('cir.shareTip')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { position: 'absolute', start: 0, end: 0, bottom: 0, paddingHorizontal: T.space.s4, paddingTop: 12, borderTopWidth: 1 },
  post: { minHeight: 52, borderRadius: T.radius.md, alignItems: 'center', justifyContent: 'center' },
});
