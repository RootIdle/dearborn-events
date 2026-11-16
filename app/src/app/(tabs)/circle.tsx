/**
 * The Circle: two things, done well.
 *   Your circle  the people you go out with (up to 25): their faces, requests waiting, Invite (a link to text them)
 *                and Find by username.
 *   Plans        pick a few events, share the plan, and your circle votes on where to go. Vote right here; the
 *                chevron opens the plan (who's in, add to calendar).
 * Reloads when you come back to it. Colors, sizes and spacing come from the Circle tokens.
 */
import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PersonAvatar } from '@/components/person-row';
import { Text } from '@/components/themed-text';
import { Skeleton, StateMessage } from '@/components/ui';
import { CircleTokens, TAB_BAR_SPACE } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { hScrollStyles, t } from '@/i18n';
import { eventText, getEventsByIds, type EventItem } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCircleColors } from '@/lib/circle-theme';
import { showFailure } from '@/lib/failure';
import { CIRCLE_MAX, closesLabel, getCircleHome, shareInvite, type CircleHome, type CirclePlan } from '@/lib/circle';
import { votePlan } from '@/lib/social';

const T = CircleTokens;

export default function CircleTab() {
  const c = useCircleColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { data, loading, error, refreshing, refresh, reload } = useAsync(async () => {
    const home = await getCircleHome();
    const ids = new Set<string>();
    for (const pl of home?.plans ?? []) for (const o of pl.options) ids.add(o.event_id);
    const events = await getEventsByIds([...ids]);
    return { home, events: new Map(events.map((e) => [e.id, e])) };
  }, [user?.id ?? null]);

  // Back from a plan or the friends screen: show what changed without a pull.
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

  const invite = () => (user ? shareInvite().catch(showFailure) : router.push('/sign-in'));
  const home = data?.home ?? null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.surface }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingTop: insets.top + T.space.s2, paddingBottom: insets.bottom + TAB_BAR_SPACE, paddingHorizontal: T.space.s4, gap: T.space.s10 }}
      refreshControl={user ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.inkMuted} /> : undefined}>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[T.type.title, { color: c.ink, fontWeight: 600 }]} accessibilityRole="header">
            {t('cir.title')}
          </Text>
          <Text style={[T.type.caption, { color: c.inkMuted }]}>{t('cir.caption2')}</Text>
        </View>
        <Pressable onPress={invite} accessibilityRole="button" accessibilityLabel={t('cir.inviteA11y')} style={({ pressed }) => [styles.invitePill, { backgroundColor: c.teal, opacity: pressed ? 0.85 : 1 }]}>
          <SymbolView name="person.badge.plus" tintColor={c.onBrand} size={16} />
          <Text style={[T.type.caption, { color: c.onBrand, fontWeight: 600 }]} numberOfLines={1}>
            {t('cir.invite')}
          </Text>
        </Pressable>
      </View>

      {!user ? (
        <SignedOut />
      ) : loading && !data ? (
        <View style={{ gap: T.space.s6 }}>
          <Skeleton height={120} radius={T.radius.md} />
          <Skeleton height={200} radius={T.radius.md} />
        </View>
      ) : error && !data ? (
        <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={refresh} icon="wifi.exclamationmark" />
      ) : home ? (
        <>
          <YourCircle home={home} onInvite={invite} />
          <Plans plans={home.plans} events={data!.events} onChange={reload} />
        </>
      ) : null}
    </ScrollView>
  );
}

/** Signed out: what the Circle is for, in two lines, and Sign in. */
function SignedOut() {
  const c = useCircleColors();
  const rows = [
    { icon: 'person.2.fill' as const, title: t('cir.why1'), body: t('cir.why1Sub') },
    { icon: 'checkmark.circle.fill' as const, title: t('cir.why2'), body: t('cir.why2Sub') },
  ];
  return (
    <View style={[styles.card, { backgroundColor: c.tint, gap: T.space.s4 }]}>
      {rows.map((r) => (
        <View key={r.title} style={{ flexDirection: 'row', gap: 12 }}>
          <SymbolView name={r.icon} tintColor={c.teal} size={22} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[T.type.body, { color: c.ink, fontWeight: 600 }]}>{r.title}</Text>
            <Text style={[T.type.caption, { color: c.inkMuted }]}>{r.body}</Text>
          </View>
        </View>
      ))}
      <Pressable onPress={() => router.push('/sign-in')} accessibilityRole="button" style={({ pressed }) => [styles.primary, { backgroundColor: c.teal, opacity: pressed ? 0.85 : 1 }]}>
        <Text style={[T.type.body, { color: c.onBrand, fontWeight: 600 }]}>{t('me.signIn')}</Text>
      </Pressable>
    </View>
  );
}

function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const c = useCircleColors();
  return (
    <View style={styles.sectionHead}>
      <Text style={[T.type.subtitle, { color: c.ink, fontWeight: 600, flex: 1 }]} accessibilityRole="header">
        {title}
      </Text>
      {action ? (
        <Pressable onPress={onAction} accessibilityRole="button" style={styles.link}>
          <Text style={[T.type.caption, { color: c.teal, fontWeight: 600 }]}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function YourCircle({ home, onInvite }: { home: CircleHome; onInvite: () => void }) {
  const c = useCircleColors();
  return (
    <View style={{ gap: T.space.s4 }}>
      <SectionTitle title={t('cir.yourCircle')} action={t('cir.manage')} onAction={() => router.push('/friends')} />
      {home.incoming.length ? (
        <Pressable onPress={() => router.push('/friends')} accessibilityRole="button" style={[styles.row, { backgroundColor: c.tint, borderRadius: T.radius.md, paddingHorizontal: T.space.s4 }]}>
          <SymbolView name="person.badge.plus" tintColor={c.teal} size={18} />
          <Text style={[T.type.body, { color: c.ink, fontWeight: 600, flex: 1 }]}>{t('cir.requests', { count: home.incoming.length })}</Text>
          <SymbolView name="chevron.forward" tintColor={c.inkMuted} size={13} />
        </Pressable>
      ) : null}
      {home.size ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[{ marginHorizontal: -T.space.s4 }, hScrollStyles().scroller]} contentContainerStyle={{ gap: 12, paddingHorizontal: T.space.s4 }}>
          {home.members.map((m) => (
            <View key={m.id} style={[styles.member, hScrollStyles().item]} accessible accessibilityLabel={m.name}>
              <PersonAvatar person={m} size={56} />
              <Text style={[T.type.caption, { color: c.inkMuted }]} numberOfLines={1}>
                {m.name.replace(/^@/, '')}
              </Text>
            </View>
          ))}
          {home.size < CIRCLE_MAX ? (
            <Pressable onPress={onInvite} accessibilityRole="button" accessibilityLabel={t('cir.inviteA11y')} style={styles.member}>
              <View style={[styles.inviteDisc, { borderColor: c.teal }]}>
                <SymbolView name="plus" tintColor={c.teal} size={20} />
              </View>
              <Text style={[T.type.caption, { color: c.teal, fontWeight: 600 }]} numberOfLines={1}>
                {t('cir.invite')}
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>
      ) : (
        <Text style={[T.type.body, { color: c.inkMuted }]}>{t('cir.emptyCircle')}</Text>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable onPress={onInvite} accessibilityRole="button" style={({ pressed }) => [styles.half, { backgroundColor: c.teal, opacity: pressed ? 0.85 : 1 }]}>
          <SymbolView name="square.and.arrow.up" tintColor={c.onBrand} size={16} />
          <Text style={[T.type.caption, { color: c.onBrand, fontWeight: 600 }]} numberOfLines={1}>
            {t('cir.sendInvite')}
          </Text>
        </Pressable>
        <Pressable onPress={() => router.push('/friends')} accessibilityRole="button" style={({ pressed }) => [styles.half, { backgroundColor: c.tint, opacity: pressed ? 0.85 : 1 }]}>
          <SymbolView name="magnifyingglass" tintColor={c.teal} size={16} />
          <Text style={[T.type.caption, { color: c.ink, fontWeight: 600 }]} numberOfLines={1}>
            {t('cir.findByName')}
          </Text>
        </Pressable>
      </View>
      <Text style={[T.type.caption, { color: c.inkMuted }]}>{t('cir.size', { count: home.size })}</Text>
    </View>
  );
}

function Plans({ plans, events, onChange }: { plans: CirclePlan[]; events: Map<string, EventItem>; onChange: () => void }) {
  const c = useCircleColors();
  const [busy, setBusy] = useState<string | null>(null);
  const vote = (plan: CirclePlan, optionId: string) => {
    setBusy(plan.id);
    votePlan(plan.id, optionId).then(onChange, showFailure).finally(() => setBusy(null));
  };
  return (
    <View style={{ gap: T.space.s4 }}>
      <SectionTitle title={t('cir.plans')} />
      <Pressable onPress={() => router.push('/plans/new')} accessibilityRole="button" style={({ pressed }) => [styles.newPlan, { borderColor: c.teal, opacity: pressed ? 0.85 : 1 }]}>
        <View style={[styles.newPlanIcon, { backgroundColor: c.teal }]}>
          <SymbolView name="plus" tintColor={c.onBrand} size={18} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[T.type.body, { color: c.ink, fontWeight: 600 }]}>{t('cir.startPlan')}</Text>
          <Text style={[T.type.caption, { color: c.inkMuted }]}>{t('cir.startPlanSub')}</Text>
        </View>
        <SymbolView name="chevron.forward" tintColor={c.inkMuted} size={13} />
      </Pressable>
      {plans.map((plan) => {
        const total = plan.options.reduce((n, o) => n + o.votes, 0);
        const locked = !!plan.locked_option_id;
        const options = locked ? plan.options.filter((o) => o.id === plan.locked_option_id) : plan.options;
        return (
          <View key={plan.id} style={[styles.card, { borderColor: c.tint, borderWidth: 1, gap: 12 }]}>
            <Pressable onPress={() => router.push({ pathname: '/plans/[id]', params: { id: plan.id } })} accessibilityRole="button" accessibilityHint={t('cir.openPlan')} style={styles.planHead}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[T.type.body, { color: c.ink, fontWeight: 600 }]}>{plan.title}</Text>
                <Text style={[T.type.caption, { color: c.inkMuted }]}>
                  {[locked ? t('cir.decided') : t('cir.votesClose', { time: closesLabel(plan.closes_at) }), t('cir.people', { count: plan.members })].join(' · ')}
                </Text>
              </View>
              <SymbolView name="chevron.forward" tintColor={c.inkMuted} size={14} />
            </Pressable>
            <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
              {options.map((o) => {
                const e = events.get(o.event_id);
                if (!e) return null;
                const share = total ? o.votes / total : 0;
                return (
                  <Pressable
                    key={o.id}
                    disabled={locked || busy === plan.id}
                    onPress={() => vote(plan, o.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: o.mine, disabled: locked }}
                    accessibilityLabel={t('cir.votesA11y', { count: o.votes, title: eventText(e).title })}
                    style={[styles.voteRow, { borderColor: o.mine ? c.teal : c.tint }]}>
                    <View style={[StyleSheet.absoluteFill, { width: `${Math.round(share * 100)}%`, backgroundColor: c.tint, borderRadius: T.radius.sm }]} />
                    {locked ? (
                      <SymbolView name="checkmark.seal.fill" tintColor={c.teal} size={20} />
                    ) : (
                      <View style={[styles.radio, { borderColor: o.mine ? c.teal : c.inkMuted }]}>{o.mine ? <View style={[styles.radioDot, { backgroundColor: c.teal }]} /> : null}</View>
                    )}
                    <Text style={[T.type.caption, { color: c.ink, flex: 1, fontWeight: 600 }]} numberOfLines={2}>
                      {eventText(e).title}
                    </Text>
                    {!locked ? <Text style={[T.type.caption, { color: c.inkMuted }]}>{o.votes}</Text> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
      {!plans.length ? <Text style={[T.type.caption, { color: c.inkMuted }]}>{t('cir.plansEmpty2')}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  invitePill: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, borderRadius: 999 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  link: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' },
  primary: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: T.radius.md, paddingHorizontal: 16 },
  half: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: T.radius.md, paddingHorizontal: 10 },
  card: { padding: T.space.s4, borderRadius: T.radius.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  member: { width: 68, alignItems: 'center', gap: 6 },
  inviteDisc: { width: 56, height: 56, borderRadius: 28, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  newPlan: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: T.space.s4, borderRadius: T.radius.md, borderWidth: 1.5, borderStyle: 'dashed', minHeight: 72 },
  newPlanIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  planHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  voteRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderRadius: T.radius.sm, borderWidth: 1, overflow: 'hidden' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
});
