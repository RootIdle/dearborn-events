/**
 * Crew Plan (docs/v2-spec 03, Plan.dc.html): title, members, closing countdown; 1 to 3 options with vote bars
 * (tap to vote, tap another to change); once locked, the winning event, a meetup point and rides with seats.
 * Ties go to the earliest event; the owner can lock early. Teens can't offer or take rides.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openEvent, Poster } from '@/components/event-card';
import { PersonAvatar } from '@/components/person-row';
import { Text } from '@/components/themed-text';
import { AvatarStack, Button, Card, Skeleton, StateMessage } from '@/components/ui';
import { fontFamilyFor } from '@/constants/fonts';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t, useI18n } from '@/i18n';
import { eventFacts, eventText, getEventsByIds } from '@/lib/api';
import { whenLine } from '@/lib/dates';
import { getMyPeople, getPlan, inviteToPlan, joinPlan, lockPlan, setMeetup, setPlanStatus, votePlan, type Plan, type RollStatus } from '@/lib/social';
import { useTheme } from '@/lib/theme';
import { timeLeft } from '@/lib/time-left';

export default function PlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { data, loading, error, refreshing, refresh, reload } = useAsync(async () => {
    const plan = await getPlan(id);
    const events = plan ? await getEventsByIds(plan.options.map((o) => o.event_id)) : [];
    return { plan, events: new Map(events.map((e) => [e.id, e])) };
  }, [id]);
  const plan = data?.plan;

  const act = (fn: () => Promise<unknown>) =>
    fn()
      .then(reload)
      .catch((e) => Alert.alert(t('states.loadError'), e instanceof Error ? e.message : String(e)));

  if (!plan) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, justifyContent: 'center' }}>
        <Stack.Screen options={{ title: t('plan.title') }} />
        {loading ? <Skeleton height={300} style={{ margin: Spacing.gutter }} /> : <StateMessage title={error ? t('states.loadError') : t('event.notListed')} action={t('states.retry')} onAction={refresh} />}
      </View>
    );
  }

  const locked = !!plan.locked_option_id;
  const total = plan.options.reduce((n, o) => n + o.votes, 0);
  const winner = locked ? plan.options.find((o) => o.id === plan.locked_option_id) : null;
  const winnerEvent = winner ? data!.events.get(winner.event_id) : null;
  const step = !locked ? 1 : plan.members.some((m) => m.status) ? 3 : 2;

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <Stack.Screen options={{ title: t('plan.title') }} />
      <ScrollView
        contentContainerStyle={{ padding: Spacing.gutter, gap: 18, paddingBottom: 120 + insets.bottom }}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.muted} />}>
        <Text variant="title" accessibilityRole="header">
          {plan.title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <AvatarStack people={plan.members} size={32} />
          <Text variant="small" color="muted" style={{ flex: 1 }} numberOfLines={2}>
            {t('plan.by', { name: plan.owner.name })} · {t('plan.members', { count: plan.members.filter((m) => m.joined).length })}
          </Text>
          <InviteButton plan={plan} onDone={reload} />
        </View>

        <View style={styles.steps} accessibilityLabel={`${step}/3`}>
          {[t('plan.vote'), t('plan.meetup'), t('plan.rollCall')].map((label, i) => (
            <View key={label} style={{ flex: 1, gap: 6 }}>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: i < step ? p.accent : p.line }} />
              <Text variant="caption" color={i < step ? 'text' : 'muted'} numberOfLines={1}>
                {i + 1} · {label}
              </Text>
            </View>
          ))}
        </View>

        {/* Options */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text variant="section">{locked ? t('plan.winner') : t('plan.options')}</Text>
          <Text variant="caption" color="accentText" style={{ fontWeight: 700 }}>
            {locked ? t('plan.locked') : new Date(plan.closes_at) > new Date() ? t('plan.closesIn', { time: timeLeft(plan.closes_at) }) : t('plan.closed')}
          </Text>
        </View>
        {!locked ? (
          <Text variant="small" color="muted" style={{ marginTop: -6 }}>
            {t('plan.voteHow')}
          </Text>
        ) : null}
        {(locked && winnerEvent ? [winner!] : plan.options).map((o) => {
          const e = data!.events.get(o.event_id);
          if (!e) return null;
          const share = total ? o.votes / total : 0;
          return (
            <Pressable
              key={o.id}
              onPress={() => (locked ? openEvent(e.id) : act(() => votePlan(plan.id, o.id)))}
              accessibilityRole="button"
              accessibilityState={{ selected: o.mine }}
              accessibilityLabel={`${eventText(e).title}. ${t('plan.votes', { count: o.votes })}`}
              style={[styles.option, { backgroundColor: p.card, borderColor: o.mine || locked ? p.accent : p.line }]}>
              <Poster event={e} style={{ width: 56, height: 56, borderRadius: 14 }} rounded={false} />
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text variant="bodyStrong" numberOfLines={2} style={{ flex: 1 }}>
                    {eventText(e).title}
                  </Text>
                  {!locked ? <Text variant="smallStrong">{t('plan.votes', { count: o.votes })}</Text> : null}
                </View>
                <Text variant="caption" color="muted" numberOfLines={2}>
                  {[whenLine(o.starts_at ? { ...e, starts_at: o.starts_at, sessions: null } : e), eventFacts(e).venue, o.mine ? t('plan.voted') : null].filter(Boolean).join(' · ')}
                </Text>
                {!locked ? (
                  <View style={[styles.bar, { backgroundColor: p.line }]}>
                    <View style={{ width: `${Math.round(share * 100)}%`, height: '100%', backgroundColor: p.accent, borderRadius: 3 }} />
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}

        {locked ? <Meetup plan={plan} onSaved={reload} /> : null}
        {locked ? <RollCall plan={plan} onChange={reload} /> : null}

        <Button
          label={plan.is_owner ? t('plan.delete') : t('plan.leave')}
          variant="danger"
          onPress={() =>
            Alert.alert(plan.is_owner ? t('plan.delete') : t('plan.leave'), undefined, [
              { text: t('common.cancel'), style: 'cancel' },
              { text: plan.is_owner ? t('plan.delete') : t('plan.leave'), style: 'destructive', onPress: () => joinPlan(plan.id, false).then(() => router.back()) },
            ])
          }
        />
      </ScrollView>

      {!locked && plan.is_owner && total > 0 ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + 12, backgroundColor: p.bg, borderTopColor: p.line }]}>
          <Button label={t('plan.lockNow')} icon="lock.fill" onPress={() => act(() => lockPlan(plan.id))} style={{ flex: 1 }} />
        </View>
      ) : null}
    </View>
  );
}

function InviteButton({ plan, onDone }: { plan: Plan; onDone: () => void }) {
  const p = useTheme();
  const invite = async () => {
    const people = await getMyPeople();
    const inPlan = new Set(plan.members.map((m) => m.id));
    const options = people.friends.filter((f) => !inPlan.has(f.id));
    if (!options.length) {
      Share.share({ message: plan.title }).catch(() => {});
      return;
    }
    Alert.alert(t('plan.invite'), undefined, [
      ...options.slice(0, 8).map((f) => ({ text: f.name, onPress: () => void inviteToPlan(plan.id, [f.id]).then(onDone) })),
      { text: t('common.cancel'), style: 'cancel' as const },
    ]);
  };
  return (
    <Pressable onPress={invite} accessibilityRole="button" style={[styles.invite, { borderColor: p.line2 }]}>
      <SymbolView name="plus" tintColor={p.text} size={13} />
      <Text variant="smallStrong">{t('plan.invite')}</Text>
    </Pressable>
  );
}

function Meetup({ plan, onSaved }: { plan: Plan; onSaved: () => void }) {
  const p = useTheme();
  const { isRTL } = useI18n();
  const [editing, setEditing] = useState(!plan.meetup_text);
  const [text, setText] = useState(plan.meetup_text ?? '');
  return (
    <Card style={{ gap: 12 }}>
      <Text variant="section">{t('plan.meetup')}</Text>
      {editing ? (
        <>
          <TextInput
            keyboardAppearance={p.dark ? 'dark' : 'light'}
            value={text}
            onChangeText={setText}
            placeholder={t('plan.meetupAdd')}
            placeholderTextColor={p.nav}
            maxLength={200}
            accessibilityLabel={t('plan.meetup')}
            style={[styles.input, { borderColor: p.line, color: p.text, textAlign: isRTL ? 'right' : 'left', fontFamily: fontFamilyFor(400, isRTL) }]}
          />
          <Button label={t('common.save')} variant="inverse" onPress={() => setMeetup(plan.id, text).then(() => (setEditing(false), onSaved()))} disabled={!text.trim()} />
        </>
      ) : (
        <Pressable onPress={() => setEditing(true)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <SymbolView name="mappin.circle.fill" tintColor={p.accentText} size={22} />
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            {plan.meetup_text}
          </Text>
          <SymbolView name="pencil" tintColor={p.muted} size={15} />
        </Pressable>
      )}
    </Card>
  );
}

const ROLL: { key: RollStatus; icon: SFSymbol; color: string }[] = [
  { key: 'ready', icon: 'sparkles', color: '#B8A4FF' },
  { key: 'on_way', icon: 'car.fill', color: '#FFC145' },
  { key: 'here', icon: 'checkmark.circle.fill', color: '#2EC4B6' },
  { key: 'late', icon: 'clock.fill', color: '#FF7AB6' },
];

/**
 * Roll call: on plan day everyone taps where they're at. The crew sees it at a glance; nobody shares a location.
 * When everyone who joined is Here, the whole crew earns the Crew Night stamp.
 */
function RollCall({ plan, onChange }: { plan: Plan; onChange: () => void }) {
  const p = useTheme();
  const joined = plan.members.filter((m) => m.joined);
  const mine = plan.members.find((m) => m.me)?.status ?? null;
  const allHere = joined.length >= 2 && joined.every((m) => m.status === 'here');
  const set = (status: RollStatus) =>
    setPlanStatus(plan.id, status)
      .then((everyone) => {
        if (everyone) Alert.alert(t('plan.rollAllHere'), t('plan.rollStamp'));
        onChange();
      })
      .catch((e) => Alert.alert(t('states.loadError'), e instanceof Error ? e.message : String(e)));
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <Text variant="section">{t('plan.rollCall')}</Text>
        <Text variant="small" color="muted">
          {t('plan.rollCallSub')}
        </Text>
      </View>
      {allHere ? (
        <View style={[styles.allHere, { backgroundColor: p.accent }]}>
          <SymbolView name="star.circle.fill" tintColor={p.onAccent} size={26} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" style={{ color: p.onAccent }}>
              {t('plan.rollAllHere')}
            </Text>
            <Text variant="caption" style={{ color: p.onAccent }}>
              {t('plan.rollStamp')}
            </Text>
          </View>
        </View>
      ) : null}
      <View style={styles.rollGrid}>
        {ROLL.map((r) => {
          const on = mine === r.key;
          return (
            <Pressable
              key={r.key}
              onPress={() => set(r.key)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={[styles.rollBtn, { borderColor: on ? r.color : p.line, backgroundColor: on ? r.color : p.card }]}>
              <SymbolView name={r.icon} tintColor={on ? p.ink : r.color} size={20} />
              <Text variant="smallStrong" style={{ color: on ? p.ink : p.text }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                {t(`plan.roll.${r.key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ gap: 10 }}>
        {joined.map((m) => {
          const r = ROLL.find((x) => x.key === m.status);
          return (
            <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <PersonAvatar person={m} size={36} />
              <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                {m.me ? t('me.you') : m.name}
              </Text>
              <View style={[styles.rollPill, { backgroundColor: r ? r.color : p.chip }]}>
                {r ? <SymbolView name={r.icon} tintColor={p.ink} size={12} /> : null}
                <Text variant="caption" style={{ color: r ? p.ink : p.muted, fontWeight: 700 }}>
                  {r ? t(`plan.roll.${r.key}`) : t('plan.roll.none')}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  steps: { flexDirection: 'row', gap: 8 },
  allHere: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14 },
  rollGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rollBtn: { width: '48%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1.5 },
  rollPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: Radius.card, borderWidth: 1.5 },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 4 },
  invite: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: Radius.button, borderWidth: 1 },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, fontSize: 16 },
  footer: { position: 'absolute', start: 0, end: 0, bottom: 0, flexDirection: 'row', paddingHorizontal: Spacing.gutter, paddingTop: 12, borderTopWidth: 1 },
});

