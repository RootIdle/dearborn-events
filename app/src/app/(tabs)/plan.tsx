/** Plan tab: my crew plans (open ones with their closing time, locked ones with the winning event). */
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Poster } from '@/components/event-card';
import { Text } from '@/components/themed-text';
import { Button, Card, Skeleton, StateMessage } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t } from '@/i18n';
import { eventText, getEventsByIds } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { getMyPlans } from '@/lib/social';
import { useTheme } from '@/lib/theme';
import { timeLeft } from '@/lib/time-left';

export default function PlanTab() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { data, loading, refreshing, refresh } = useAsync(async () => {
    const plans = await getMyPlans();
    const events = await getEventsByIds([...new Set(plans.flatMap((x) => [x.winner_event_id, ...(x.event_ids ?? [])]).filter(Boolean) as string[])]);
    return { plans, events: new Map(events.map((e) => [e.id, e])) };
  }, [user?.id ?? null]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: p.bg }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingTop: insets.top + Spacing.two, paddingHorizontal: Spacing.gutter, paddingBottom: Spacing.six, gap: 16 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.muted} />}>
      <View style={styles.head}>
        <Text variant="display" accessibilityRole="header">
          {t('plan.title')}
        </Text>
      </View>
      {user ? <Button label={t('plan.new')} icon="plus" onPress={() => router.push('/plans/new')} /> : null}

      {!user ? (
        <Card style={{ gap: 12 }}>
          <Text variant="headline">{t('home.startPlan')}</Text>
          <Text variant="small" color="muted">
            {t('ev.crewSub')}
          </Text>
          <Button label={t('me.signIn')} onPress={() => router.push('/sign-in')} />
        </Card>
      ) : loading && !data ? (
        [0, 1].map((i) => <Skeleton key={i} height={120} radius={Radius.card} />)
      ) : !data?.plans.length ? (
        <StateMessage title={t('plan.empty')} icon="person.3" />
      ) : (
        data.plans.map((plan) => {
          const winner = plan.winner_event_id ? data.events.get(plan.winner_event_id) : null;
          const first = winner ?? data.events.get(plan.event_ids?.[0] ?? '');
          return (
            <Pressable
              key={plan.id}
              onPress={() => router.push({ pathname: '/plans/[id]', params: { id: plan.id } })}
              accessibilityRole="button"
              style={({ pressed }) => [styles.card, { backgroundColor: p.card, borderColor: plan.joined ? p.line : p.accent, opacity: pressed ? 0.88 : 1 }]}>
              {first ? <Poster event={first} style={{ width: 64, height: 64, borderRadius: 16 }} rounded={false} /> : null}
              <View style={{ flex: 1, gap: 4 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {plan.title}
                </Text>
                <Text variant="caption" color="muted" numberOfLines={1}>
                  {winner ? `${t('plan.winner')} ${eventText(winner).title}` : t('plan.closesIn', { time: timeLeft(plan.closes_at) })}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <SymbolView name={plan.locked ? 'lock.fill' : 'hand.raised.fill'} tintColor={plan.locked ? p.teal : p.accentText} size={12} />
                  <Text variant="caption" style={{ color: plan.locked ? p.teal : p.accentText, fontWeight: 700 }}>
                    {plan.locked ? t('plan.locked') : plan.joined ? t('plan.vote') : t('circle.join')} · {t('plan.members', { count: plan.members })}
                  </Text>
                </View>
              </View>
              <SymbolView name="chevron.forward" tintColor={p.nav} size={13} />
            </Pressable>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: Radius.card, borderWidth: 1.5 },
});
