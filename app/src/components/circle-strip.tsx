/**
 * The Circle on an event page (HANDOFF §2.4):
 *   CircleStrip  "Sara and 2 others from your circle are going" (or saved this, or are voting on it), hidden at zero,
 *                and Ask my circle: adds the event to an open plan or starts one. Shows "Sent to circle" once it's in one.
 *   PulseHere    the top tip for this event and "All N tips", hidden at zero; "At this event? Share a tip" while it's on.
 * Both reload when you come back to the page.
 */
import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useRef } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { TipCard } from '@/components/pulse-card';
import { Text } from '@/components/themed-text';
import { AvatarStack } from '@/components/ui';
import { CircleTokens } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { intlLocale, t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useCircleColors } from '@/lib/circle-theme';
import { showFailure } from '@/lib/failure';
import { addPlanOption, getEventCircle, getPulse, getPulseCount } from '@/lib/pulse';
import { startPlan } from '@/lib/social';

const T = CircleTokens;

function useReloadOnFocus(reload: () => void) {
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
}

export function CircleStrip({ eventId, canPlan }: { eventId: string; canPlan: boolean }) {
  const c = useCircleColors();
  const { user } = useAuth();
  const { data, reload } = useAsync(() => getEventCircle(eventId), [eventId, user?.id ?? null]);
  useReloadOnFocus(reload);
  if (!user) return null;

  const ask = () => {
    const plans = data?.open_plans ?? [];
    if (!plans.length) return startPlan(eventId);
    Alert.alert(t('cir.askCircle'), undefined, [
      ...plans.slice(0, 4).map((p) => ({ text: t('cir.addTo', { title: p.title }), onPress: () => void addPlanOption(p.id, eventId).then(reload, showFailure) })),
      { text: t('cir.newPlan'), onPress: () => startPlan(eventId) },
      { text: t('common.cancel'), style: 'cancel' as const },
    ]);
  };

  const n = data?.count ?? 0;
  const first = data?.people[0]?.name.replace(/^@/, '') ?? '';
  const who = n === 1 ? t('cir.stripOne', { name: first }) : t('cir.stripMany', { name: first, count: n - 1 });
  const day = data?.voting_closes ? new Intl.DateTimeFormat(intlLocale(), { weekday: 'long', timeZone: 'America/Detroit' }).format(new Date(data.voting_closes)) : '';
  const ctx = data?.context === 'saved' ? t('cir.ctxSaved', { count: n }) : data?.context === 'voting' ? t('cir.ctxVoting', { count: n, day }) : t('cir.ctxGoing', { count: n });

  return (
    <View style={{ gap: 12 }}>
      {n > 0 && data ? (
        <View style={styles.row} accessible accessibilityLabel={`${who} ${ctx}`}>
          <AvatarStack people={data.people} size={32} />
          <Text style={[T.type.caption, { color: c.ink, flex: 1 }]}>
            <Text style={[T.type.caption, { color: c.ink, fontWeight: 600 }]}>{who}</Text> {ctx}
          </Text>
        </View>
      ) : null}
      {canPlan ? (
        <Pressable
          onPress={data?.in_plan ? () => router.navigate('/circle') : ask}
          accessibilityRole="button"
          accessibilityState={{ selected: !!data?.in_plan }}
          style={({ pressed }) => [styles.ask, { borderColor: c.teal, backgroundColor: data?.in_plan ? c.teal : 'transparent', opacity: pressed ? 0.85 : 1 }]}>
          <SymbolView name={data?.in_plan ? 'checkmark.circle.fill' : 'person.3.fill'} tintColor={data?.in_plan ? c.onBrand : c.teal} size={17} />
          <Text style={[T.type.body, { color: data?.in_plan ? c.onBrand : c.teal, fontWeight: 600 }]}>{data?.in_plan ? t('cir.sentCircle') : t('cir.askCircle')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function PulseHere({ eventId, live }: { eventId: string; live: boolean }) {
  const c = useCircleColors();
  const { user } = useAuth();
  const { data, reload } = useAsync(async () => {
    const [tips, count] = await Promise.all([getPulse(eventId, 1), getPulseCount(eventId)]);
    return { tip: tips[0] ?? null, count };
  }, [eventId]);
  useReloadOnFocus(reload);
  const share = () => (user ? router.push({ pathname: '/tip', params: { event: eventId } }) : router.push('/sign-in'));

  if (!data?.tip && !live) return null;
  return (
    <View style={{ gap: 12 }}>
      {data?.tip ? (
        <>
          <View style={styles.head}>
            <Text style={[T.type.subtitle, { color: c.ink, fontWeight: 600, flex: 1 }]} accessibilityRole="header">
              {t('cir.pulseHere')}
            </Text>
            <Pressable onPress={() => router.push({ pathname: '/pulse', params: { event: eventId } })} accessibilityRole="button" style={styles.link}>
              <Text style={[T.type.caption, { color: c.teal, fontWeight: 600 }]}>{t('cir.allTips', { count: data.count })}</Text>
            </Pressable>
          </View>
          <TipCard key={data.tip.id} tip={data.tip} top showPlace={false} onRemoved={reload} />
        </>
      ) : null}
      {live ? (
        <Pressable onPress={share} accessibilityRole="button" style={({ pressed }) => [styles.share, { backgroundColor: c.tint, opacity: pressed ? 0.85 : 1 }]}>
          <SymbolView name="plus.bubble.fill" tintColor={c.teal} size={18} />
          <Text style={[T.type.body, { color: c.ink, fontWeight: 600, flex: 1 }]}>{t('cir.shareTipHere')}</Text>
          <SymbolView name="chevron.forward" tintColor={c.inkMuted} size={13} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ask: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: T.radius.md, borderWidth: 1.5 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  link: { minHeight: 44, justifyContent: 'center' },
  share: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: T.space.s4, borderRadius: T.radius.md },
});
