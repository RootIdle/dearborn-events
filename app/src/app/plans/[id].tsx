/**
 * Plan detail (Social Circle Changes/circle/HANDOFF.md §2.3):
 *   ••• menu      Edit name and Close plan (the owner), Report, Leave (or Delete, the owner)
 *   Header        "PLAN · {date}", title, "{creator} started this for N people · voting closes {time}"
 *   Vote          up to 4 Explore events with vote bars (tap to vote, tap another to change), "+ Add an event"
 *   Pulse         a confirmed tip for the leading event, when there is one
 *   Who's in      everyone's quick reply: I'm in, Running late, Can't make it, No answer yet
 *   Footer        the quick replies, and Add to calendar once the plan is decided
 * No free-text chat: quick replies only. Ties go to the earliest event; voting closes on time (server side).
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openEvent, Poster } from '@/components/event-card';
import { PersonAvatar } from '@/components/person-row';
import { askReason, TipCard } from '@/components/pulse-card';
import { Text } from '@/components/themed-text';
import { Skeleton, StateMessage } from '@/components/ui';
import { fontFamilyFor } from '@/constants/fonts';
import { CircleTokens } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t, useI18n } from '@/i18n';
import { addToCalendar } from '@/lib/add-to-calendar';
import { eventFacts, eventText, getEventsByIds } from '@/lib/api';
import { useCircleColors } from '@/lib/circle-theme';
import { formatShortDate, whenLine } from '@/lib/dates';
import { showFailure } from '@/lib/failure';
import { closesLabel, getPulse, renamePlan, reportContent, setPlanReply, type PlanReply } from '@/lib/pulse';
import { getMyPeople, getPlan, inviteToPlan, joinPlan, lockPlan, setMeetup, votePlan, type Plan } from '@/lib/social';

const T = CircleTokens;
const REPLIES: PlanReply[] = ['in', 'late', 'out'];

export default function PlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useCircleColors();
  const insets = useSafeAreaInsets();
  const { data, loading, error, refreshing, refresh, reload } = useAsync(async () => {
    const plan = await getPlan(id);
    const events = plan ? await getEventsByIds(plan.options.map((o) => o.event_id)) : [];
    // The leading option (most votes, ties to the earliest event), and its best confirmed tip.
    const lead = plan ? (plan.options.find((o) => o.id === plan.locked_option_id) ?? [...plan.options].sort((a, b) => b.votes - a.votes)[0]) : null;
    const tip = lead ? (await getPulse(lead.event_id, 1).catch(() => [])).find((x) => x.confirmed) ?? null : null;
    return { plan, lead, tip, events: new Map(events.map((e) => [e.id, e])) };
  }, [id]);
  const plan = data?.plan;
  const [busy, setBusy] = useState(false);

  const act = (fn: () => Promise<unknown>) => {
    setBusy(true);
    fn().then(reload, showFailure).finally(() => setBusy(false));
  };

  if (!plan) {
    return (
      <View style={{ flex: 1, backgroundColor: c.surface, justifyContent: 'center' }}>
        <Stack.Screen options={{ title: t('cir.title') }} />
        {loading ? <Skeleton height={300} style={{ margin: T.space.s4 }} /> : <StateMessage title={error ? t('states.loadError') : t('event.notListed')} action={t('states.retry')} onAction={refresh} />}
      </View>
    );
  }

  const locked = !!plan.locked_option_id;
  const open = !locked && new Date(plan.closes_at) > new Date();
  const total = plan.options.reduce((n, o) => n + o.votes, 0);
  const lead = data!.lead;
  const leadEvent = lead ? data!.events.get(lead.event_id) : undefined;
  const winnerEvent = locked && lead ? leadEvent : undefined;
  const me = plan.members.find((m) => m.me);
  const myReply = (me as { reply?: PlanReply | null } | undefined)?.reply ?? null;

  const menu = () => {
    const owner = plan.is_owner;
    Alert.alert(t('cir.menu'), undefined, [
      ...(owner
        ? [
            { text: t('cir.edit'), onPress: () => rename() },
            ...(open
              ? [{ text: t('cir.closePlan'), onPress: () => Alert.alert(t('cir.closePlan'), t('cir.closeMsg'), [{ text: t('common.cancel'), style: 'cancel' as const }, { text: t('cir.closePlan'), onPress: () => act(() => lockPlan(plan.id)) }]) }]
              : []),
          ]
        : []),
      { text: t('plan.invite'), onPress: () => invite() },
      ...(owner ? [] : [{ text: t('cir.reportPlan'), onPress: () => askReason((r) => void reportContent('plan', plan.id, r).then(() => Alert.alert(t('cir.reportThanks')), showFailure)) }]),
      {
        text: owner ? t('cir.deletePlan') : t('cir.leave'),
        style: 'destructive' as const,
        onPress: () =>
          Alert.alert(owner ? t('cir.deletePlan') : t('cir.leave'), undefined, [
            { text: t('common.cancel'), style: 'cancel' },
            { text: owner ? t('cir.deletePlan') : t('cir.leave'), style: 'destructive', onPress: () => void joinPlan(plan.id, false).then(() => router.back(), showFailure) },
          ]),
      },
      { text: t('common.cancel'), style: 'cancel' as const },
    ]);
  };

  const rename = () => {
    Alert.prompt?.(t('cir.renameTitle'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.save'), onPress: (v?: string) => v?.trim() && act(() => renamePlan(plan.id, v.trim())) },
    ], 'plain-text', plan.title);
  };

  const invite = async () => {
    const people = await getMyPeople().catch((e) => (showFailure(e), null));
    if (!people) return;
    const inPlan = new Set(plan.members.map((m) => m.id));
    const options = people.friends.filter((f) => !inPlan.has(f.id));
    if (!options.length) {
      Share.share({ message: plan.title }).catch(() => {});
      return;
    }
    Alert.alert(t('plan.invite'), undefined, [
      ...options.slice(0, 8).map((f) => ({ text: f.name, onPress: () => void inviteToPlan(plan.id, [f.id]).then(reload, showFailure) })),
      { text: t('common.cancel'), style: 'cancel' as const },
    ]);
  };

  const kickerDate = leadEvent ? formatShortDate(lead?.starts_at ?? leadEvent.starts_at) : formatShortDate(plan.closes_at);

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <Stack.Screen
        options={{
          title: '',
          headerBackTitle: t('cir.title'),
          headerRight: () => (
            <Pressable onPress={menu} accessibilityRole="button" accessibilityLabel={t('cir.menu')} style={styles.headerBtn}>
              <SymbolView name="ellipsis.circle" tintColor={c.teal} size={22} />
            </Pressable>
          ),
        }}
      />
      <ScrollView
        contentContainerStyle={{ padding: T.space.s4, gap: T.space.s6, paddingBottom: 190 + insets.bottom }}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.inkMuted} />}>
        {/* Header */}
        <View style={{ gap: 6 }}>
          <Text style={[T.type.label, { color: c.teal, fontWeight: 600, textTransform: 'uppercase' }]}>{t('cir.planKicker', { date: kickerDate })}</Text>
          <Text style={[T.type.title, { color: c.ink, fontWeight: 600 }]} accessibilityRole="header">
            {plan.title}
          </Text>
          <Text style={[T.type.caption, { color: c.inkMuted }]}>
            {t('cir.startedFor', { name: plan.owner.name, count: plan.members.length })} · {locked || !open ? t('cir.votingClosed') : t('cir.votingCloses', { time: closesLabel(plan.closes_at) })}
          </Text>
        </View>

        {/* Vote */}
        <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
          {(locked && winnerEvent ? plan.options.filter((o) => o.id === plan.locked_option_id) : plan.options).map((o) => {
            const e = data!.events.get(o.event_id);
            if (!e) return null;
            const share = total ? o.votes / total : 0;
            return (
              <Pressable
                key={o.id}
                disabled={busy || (!open && !locked)}
                onPress={() => (locked ? openEvent(e.id) : act(() => votePlan(plan.id, o.id)))}
                accessibilityRole={locked ? 'button' : 'radio'}
                accessibilityState={locked ? undefined : { checked: o.mine }}
                accessibilityLabel={t('cir.votesA11y', { count: o.votes, title: eventText(e).title })}
                style={[styles.option, { borderColor: o.mine || locked ? c.teal : c.tint }]}>
                <Poster event={e} style={{ width: 52, height: 52, borderRadius: T.radius.sm }} rounded={false} />
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Text style={[T.type.body, { color: c.ink, fontWeight: 600, flex: 1 }]} numberOfLines={2}>
                      {eventText(e).title}
                    </Text>
                    {!locked ? <Text style={[T.type.caption, { color: c.ink, fontWeight: 600 }]}>{t('plan.votes', { count: o.votes })}</Text> : null}
                  </View>
                  <Text style={[T.type.caption, { color: c.inkMuted }]} numberOfLines={2}>
                    {[whenLine(o.starts_at ? { ...e, starts_at: o.starts_at, sessions: null } : e), eventFacts(e).venue].filter(Boolean).join(' · ')}
                  </Text>
                  {!locked ? (
                    <View style={[styles.bar, { backgroundColor: c.tint }]}>
                      <View style={{ width: `${Math.round(share * 100)}%`, height: '100%', backgroundColor: c.teal, borderRadius: 3 }} />
                    </View>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
          {open && plan.options.length < 4 ? (
            <Pressable onPress={() => router.push({ pathname: '/plans/new', params: { addTo: plan.id } })} accessibilityRole="button" style={[styles.add, { borderColor: c.teal }]}>
              <SymbolView name="plus" tintColor={c.teal} size={15} />
              <Text style={[T.type.caption, { color: c.teal, fontWeight: 600 }]}>{t('cir.addEvent')}</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Pulse for the leading option */}
        {data?.tip ? (
          <View style={{ gap: 8 }}>
            <Text style={[T.type.label, { color: c.inkMuted, fontWeight: 600, textTransform: 'uppercase' }]}>{t('cir.pulseHere')}</Text>
            <TipCard tip={data.tip} top showPlace={false} />
          </View>
        ) : null}

        {locked ? <Meetup plan={plan} onSaved={reload} /> : null}

        {/* Who's in */}
        <View style={{ gap: 12 }}>
          <Text style={[T.type.subtitle, { color: c.ink, fontWeight: 600 }]} accessibilityRole="header">
            {t('cir.whosIn')}
          </Text>
          {plan.members.map((m) => {
            const r = (m as { reply?: PlanReply | null }).reply ?? null;
            const tag = r === 'in' ? { bg: c.teal, fg: c.onBrand } : r === 'late' ? { bg: c.amber, fg: T.onAmber } : r === 'out' ? { bg: c.tint, fg: c.ink } : { bg: 'transparent', fg: c.inkMuted };
            return (
              <View key={m.id} style={styles.member} accessible accessibilityLabel={`${m.me ? t('me.you') : m.name}: ${t(`cir.reply.${r ?? 'none'}` as never)}`}>
                <PersonAvatar person={m} size={40} />
                <Text style={[T.type.body, { color: c.ink, flex: 1 }]} numberOfLines={1}>
                  {m.me ? t('me.you') : m.name}
                </Text>
                <View style={[styles.tag, { backgroundColor: tag.bg, borderColor: r ? tag.bg : c.inkMuted }]}>
                  <Text style={[T.type.label, { color: tag.fg, fontWeight: 600 }]} numberOfLines={1}>
                    {t(`cir.reply.${r ?? 'none'}` as never)}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      {/* Quick replies */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12, backgroundColor: c.surface, borderTopColor: c.tint }]}>
        <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="radiogroup">
          {REPLIES.map((r) => {
            const on = myReply === r;
            return (
              <Pressable
                key={r}
                disabled={busy}
                onPress={() => act(() => setPlanReply(plan.id, on ? null : r))}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                style={[styles.reply, { backgroundColor: on ? (r === 'late' ? c.amber : r === 'in' ? c.teal : c.ink) : c.tint }]}>
                <Text
                  style={[T.type.caption, { color: on ? (r === 'late' ? T.onAmber : c.surface) : c.ink, fontWeight: 600, textAlign: 'center' }]}
                  numberOfLines={2}>
                  {t(`cir.reply.${r}` as never)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable
          disabled={!winnerEvent}
          onPress={() => winnerEvent && addToCalendar(winnerEvent)}
          accessibilityRole="button"
          accessibilityState={{ disabled: !winnerEvent }}
          style={[styles.calendar, { opacity: winnerEvent ? 1 : 0.6 }]}>
          <SymbolView name="calendar.badge.plus" tintColor={winnerEvent ? c.teal : c.inkMuted} size={16} />
          <Text style={[T.type.caption, { color: winnerEvent ? c.teal : c.inkMuted, fontWeight: 600 }]}>{winnerEvent ? t('cir.addCalendar') : t('cir.calendarWhenDecided')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Meetup({ plan, onSaved }: { plan: Plan; onSaved: () => void }) {
  const c = useCircleColors();
  const { isRTL } = useI18n();
  const [editing, setEditing] = useState(!plan.meetup_text);
  const [text, setText] = useState(plan.meetup_text ?? '');
  return (
    <View style={[styles.card, { backgroundColor: c.tint }]}>
      <Text style={[T.type.body, { color: c.ink, fontWeight: 600 }]}>{t('plan.meetup')}</Text>
      {editing ? (
        <>
          <TextInput
            keyboardAppearance={c === CircleTokens.dark ? 'dark' : 'light'}
            value={text}
            onChangeText={setText}
            placeholder={t('plan.meetupAdd')}
            placeholderTextColor={c.inkMuted}
            maxLength={200}
            accessibilityLabel={t('plan.meetup')}
            style={[styles.input, T.type.body, { borderColor: c.surface, backgroundColor: c.surface, color: c.ink, textAlign: isRTL ? 'right' : 'left', fontFamily: fontFamilyFor(400, isRTL) }]}
          />
          <Pressable
            disabled={!text.trim()}
            onPress={() => setMeetup(plan.id, text).then(() => (setEditing(false), onSaved()), showFailure)}
            accessibilityRole="button"
            style={[styles.save, { backgroundColor: text.trim() ? c.teal : c.surface }]}>
            <Text style={[T.type.body, { color: text.trim() ? c.onBrand : c.inkMuted, fontWeight: 600 }]}>{t('common.save')}</Text>
          </Pressable>
        </>
      ) : (
        <Pressable onPress={() => setEditing(true)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
          <SymbolView name="mappin.circle.fill" tintColor={c.teal} size={22} />
          <Text style={[T.type.body, { color: c.ink, flex: 1 }]}>{plan.meetup_text}</Text>
          <SymbolView name="pencil" tintColor={c.inkMuted} size={15} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  headerBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: T.radius.md, borderWidth: 1.5 },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 4 },
  add: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: T.radius.md, borderWidth: 1, borderStyle: 'dashed' },
  card: { padding: T.space.s4, borderRadius: T.radius.md, gap: 12 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1, maxWidth: 150 },
  footer: { position: 'absolute', start: 0, end: 0, bottom: 0, paddingHorizontal: T.space.s4, paddingTop: 12, borderTopWidth: 1, gap: 6 },
  reply: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, borderRadius: T.radius.md },
  calendar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14 },
  save: { minHeight: 48, borderRadius: T.radius.md, alignItems: 'center', justifyContent: 'center' },
});
