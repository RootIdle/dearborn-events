/**
 * The Circle (Social Circle Changes/circle/HANDOFF.md §2.1), top to bottom:
 *   Header          "Circle", caption, Invite (shares a link)
 *   Dearborn Pulse  the 3 most useful live tips (confirmed first, then newest), See all, Share a tip. Everyone sees it.
 *   Your circle     avatars (amber ring: has a plan this weekend), Invite disc, "X of your Y are going out"
 *   Plans           open plans with inline votes; the chevron opens the plan
 *   Circle activity the last 3 things your people did
 *   Guide level     tips of yours that 3+ people confirmed this month
 * Reloads when you come back to it. Colors, sizes and spacing come from the Circle tokens.
 */
import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PersonAvatar } from '@/components/person-row';
import { TipCard } from '@/components/pulse-card';
import { Text } from '@/components/themed-text';
import { Skeleton, StateMessage } from '@/components/ui';
import { CircleTokens } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { hScrollStyles, t } from '@/i18n';
import { eventText, getEventsByIds, type EventItem } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCircleColors } from '@/lib/circle-theme';
import { showFailure } from '@/lib/failure';
import { closesLabel, getCircleHome, getPulse, guideLevel, shareInvite, type CircleActivity, type CircleHome, type CirclePlan } from '@/lib/pulse';
import { votePlan } from '@/lib/social';

const T = CircleTokens;

export default function CircleTab() {
  const c = useCircleColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { data, loading, error, refreshing, refresh, reload } = useAsync(async () => {
    const [tips, home] = await Promise.all([getPulse(null, 3), getCircleHome()]);
    const ids = new Set<string>();
    for (const pl of home?.plans ?? []) for (const o of pl.options) ids.add(o.event_id);
    for (const a of home?.activity ?? []) if (a.event_id) ids.add(a.event_id);
    const events = await getEventsByIds([...ids]);
    return { tips, home, events: new Map(events.map((e) => [e.id, e])) };
  }, [user?.id ?? null]);

  // Back from sharing a tip or a plan: show what's new without a pull.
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
      contentContainerStyle={{ paddingTop: insets.top + T.space.s2, paddingBottom: T.space.s10, paddingHorizontal: T.space.s4, gap: T.space.s10 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.inkMuted} />}>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[T.type.title, { color: c.ink, fontWeight: 600 }]} accessibilityRole="header">
            {t('cir.title')}
          </Text>
          <Text style={[T.type.caption, { color: c.inkMuted }]}>{t('cir.caption')}</Text>
        </View>
        <Pressable onPress={invite} accessibilityRole="button" accessibilityLabel={t('cir.inviteA11y')} style={({ pressed }) => [styles.invitePill, { backgroundColor: c.teal, opacity: pressed ? 0.85 : 1 }]}>
          <SymbolView name="person.badge.plus" tintColor={c.onBrand} size={16} />
          <Text style={[T.type.caption, { color: c.onBrand, fontWeight: 600 }]} numberOfLines={1}>
            {t('cir.invite')}
          </Text>
        </Pressable>
      </View>

      {/* Dearborn Pulse */}
      <View style={{ gap: T.space.s4 }}>
        <View style={styles.sectionHead}>
          <Text style={[T.type.subtitle, { color: c.ink, fontWeight: 600, flexShrink: 1 }]} accessibilityRole="header">
            {t('cir.pulse')}
          </Text>
          <View style={[styles.badge, { backgroundColor: c.tint }]}>
            <Text style={[T.type.label, { color: c.teal, fontWeight: 600 }]} maxFontSizeMultiplier={1.3}>
              {t('cir.last3')}
            </Text>
          </View>
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => router.push('/pulse')} accessibilityRole="button" style={styles.link}>
            <Text style={[T.type.caption, { color: c.teal, fontWeight: 600 }]}>{t('common.seeAll')}</Text>
          </Pressable>
        </View>
        {loading && !data ? (
          <Skeleton height={150} radius={T.radius.md} />
        ) : error && !data ? (
          <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={refresh} icon="wifi.exclamationmark" />
        ) : data?.tips.length ? (
          data.tips.map((tip, i) => <TipCard key={tip.id} tip={tip} top={i === 0} />)
        ) : (
          <Text style={[T.type.body, { color: c.inkMuted }]}>{t('cir.pulseEmpty')}</Text>
        )}
        <Pressable onPress={() => (user ? router.push('/tip') : router.push('/sign-in'))} accessibilityRole="button" style={({ pressed }) => [styles.primary, { backgroundColor: c.teal, opacity: pressed ? 0.85 : 1 }]}>
          <SymbolView name="plus.bubble.fill" tintColor={c.onBrand} size={18} />
          <Text style={[T.type.body, { color: c.onBrand, fontWeight: 600 }]}>{t('cir.shareTip')}</Text>
        </Pressable>
      </View>

      {!user ? (
        <View style={[styles.card, { backgroundColor: c.tint, gap: T.space.s4 }]}>
          <Text style={[T.type.body, { color: c.ink }]}>{t('cir.signedOut')}</Text>
          <Pressable onPress={() => router.push('/sign-in')} accessibilityRole="button" style={({ pressed }) => [styles.primary, { backgroundColor: c.teal, opacity: pressed ? 0.85 : 1 }]}>
            <Text style={[T.type.body, { color: c.onBrand, fontWeight: 600 }]}>{t('me.signIn')}</Text>
          </Pressable>
        </View>
      ) : home ? (
        <>
          <YourCircle home={home} onInvite={invite} />
          <Plans plans={home.plans} events={data!.events} onChange={reload} />
          {home.activity.length ? <Activity items={home.activity} events={data!.events} /> : null}
          <GuideCard home={home} />
        </>
      ) : loading ? (
        <Skeleton height={220} radius={T.radius.md} />
      ) : null}
    </ScrollView>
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
      <SectionTitle title={t('cir.yourCircle')} action={t('cir.size', { count: home.size })} onAction={() => router.push('/friends')} />
      {home.incoming.length ? (
        <Pressable onPress={() => router.push('/friends')} accessibilityRole="button" style={[styles.row, { backgroundColor: c.tint, borderRadius: T.radius.md, paddingHorizontal: T.space.s4 }]}>
          <SymbolView name="person.badge.plus" tintColor={c.teal} size={18} />
          <Text style={[T.type.body, { color: c.ink, fontWeight: 600, flex: 1 }]}>{t('cir.requests', { count: home.incoming.length })}</Text>
          <SymbolView name="chevron.forward" tintColor={c.inkMuted} size={13} />
        </Pressable>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[{ marginHorizontal: -T.space.s4 }, hScrollStyles().scroller]} contentContainerStyle={{ gap: 12, paddingHorizontal: T.space.s4 }}>
        {home.members.map((m) => (
          <View key={m.id} style={[styles.member, hScrollStyles().item]} accessible accessibilityLabel={m.weekend ? `${m.name}. ${t('cir.legend')}` : m.name}>
            <View style={[styles.ring, { borderColor: m.weekend ? c.amber : 'transparent' }]}>
              <PersonAvatar person={m} size={56} />
            </View>
            <Text style={[T.type.caption, { color: c.inkMuted }]} numberOfLines={1}>
              {m.name.replace(/^@/, '')}
            </Text>
          </View>
        ))}
        <Pressable onPress={onInvite} accessibilityRole="button" accessibilityLabel={t('cir.inviteA11y')} style={styles.member}>
          <View style={[styles.ring, { borderColor: 'transparent' }]}>
            <View style={[styles.inviteDisc, { borderColor: c.teal }]}>
              <SymbolView name="plus" tintColor={c.teal} size={20} />
            </View>
          </View>
          <Text style={[T.type.caption, { color: c.teal, fontWeight: 600 }]} numberOfLines={1}>
            {t('cir.invite')}
          </Text>
        </Pressable>
      </ScrollView>
      <View style={{ gap: 4 }}>
        <Text style={[T.type.body, { color: c.ink }]}>
          {!home.size ? t('cir.emptyCircle') : home.going_out ? t('cir.goingOut', { count: home.going_out, total: home.size }) : t('cir.goingOutNone')}
        </Text>
        {home.size ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={[styles.legendDot, { borderColor: c.amber }]} />
            <Text style={[T.type.caption, { color: c.inkMuted, flex: 1 }]}>{t('cir.legend')}</Text>
          </View>
        ) : null}
      </View>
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
      {!plans.length ? <Text style={[T.type.body, { color: c.inkMuted }]}>{t('cir.plansEmpty')}</Text> : null}
      {plans.map((plan) => {
        const total = plan.options.reduce((n, o) => n + o.votes, 0);
        const locked = !!plan.locked_option_id;
        const options = locked ? plan.options.filter((o) => o.id === plan.locked_option_id) : plan.options;
        return (
          <View key={plan.id} style={[styles.card, { borderColor: c.tint, borderWidth: 1, gap: 12 }]}>
            <Pressable onPress={() => router.push({ pathname: '/plans/[id]', params: { id: plan.id } })} accessibilityRole="button" accessibilityHint={t('cir.openPlan')} style={styles.planHead}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[T.type.body, { color: c.ink, fontWeight: 600 }]}>{plan.title}</Text>
                <Text style={[T.type.caption, { color: c.inkMuted }]}>{locked ? t('cir.decided') : t('cir.votesClose', { time: closesLabel(plan.closes_at) })}</Text>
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
                    <View style={[styles.radio, { borderColor: o.mine ? c.teal : c.inkMuted }]}>{o.mine ? <View style={[styles.radioDot, { backgroundColor: c.teal }]} /> : null}</View>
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
    </View>
  );
}

function Activity({ items, events }: { items: CircleActivity[]; events: Map<string, EventItem> }) {
  const c = useCircleColors();
  return (
    <View style={{ gap: T.space.s4 }}>
      <SectionTitle title={t('cir.activity')} />
      {items.map((a, i) => {
        const e = a.event_id ? events.get(a.event_id) : undefined;
        const name = a.person.name.replace(/^@/, '');
        const ev = e ? eventText(e).title : '';
        const line =
          a.kind === 'going' ? t('cir.actGoing', { name, event: ev })
          : a.kind === 'saved' ? t('cir.actSaved', { name, event: ev })
          : a.kind === 'plan' ? t('cir.actPlan', { name, title: a.title ?? '' })
          : t('cir.actTip', { name, count: a.yes ?? 3 });
        const go = a.kind === 'plan' && a.ref ? () => router.push({ pathname: '/plans/[id]', params: { id: a.ref! } }) : e ? () => router.push({ pathname: '/event/[id]', params: { id: e.id } }) : undefined;
        return (
          <Pressable key={`${a.kind}-${a.ref ?? a.event_id}-${i}`} onPress={go} disabled={!go} accessibilityRole={go ? 'button' : 'text'} style={styles.row}>
            <PersonAvatar person={a.person} size={36} />
            <Text style={[T.type.caption, { color: c.ink, flex: 1 }]}>{line}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function GuideCard({ home }: { home: CircleHome }) {
  const c = useCircleColors();
  const g = guideLevel(home.guide.this_month);
  const best = guideLevel(home.guide.best_month);
  return (
    <View style={[styles.card, { backgroundColor: c.teal, gap: 10 }]} accessible accessibilityLabel={`${t('cir.guide')}: ${t(`cir.levels.${g.level}` as never)}`}>
      <Text style={[T.type.label, { color: c.onBrand, fontWeight: 600, textTransform: 'uppercase', opacity: 0.85 }]}>{t('cir.guide')}</Text>
      <Text style={[T.type.subtitle, { color: c.onBrand, fontWeight: 600 }]}>{t(`cir.levels.${g.level}` as never)}</Text>
      <View style={[styles.bar, { backgroundColor: 'rgba(255,255,255,0.25)' }]}>
        <View style={{ width: `${Math.round(g.progress * 100)}%`, height: '100%', backgroundColor: c.amber, borderRadius: 4 }} />
      </View>
      <Text style={[T.type.caption, { color: c.onBrand }]}>
        {t('cir.guideLine', { count: home.guide.this_month })} {g.next ? t('cir.guideNext', { count: g.remaining, level: t(`cir.levels.${g.next}` as never) }) : t('cir.guideTop')}
      </Text>
      {home.guide.best_month > home.guide.this_month && best.level !== 'newcomer' ? (
        <Text style={[T.type.caption, { color: c.onBrand, opacity: 0.85 }]}>{t('cir.guideBest', { level: t(`cir.levels.${best.level}` as never) })}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  invitePill: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, borderRadius: 999 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: T.radius.sm },
  link: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' },
  primary: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: T.radius.md, paddingHorizontal: 16 },
  card: { padding: T.space.s4, borderRadius: T.radius.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  member: { width: 68, alignItems: 'center', gap: 6 },
  ring: { padding: 3, borderRadius: 999, borderWidth: 2.5 },
  inviteDisc: { width: 56, height: 56, borderRadius: 28, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  legendDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2.5 },
  planHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  voteRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderRadius: T.radius.sm, borderWidth: 1, overflow: 'hidden' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
});
