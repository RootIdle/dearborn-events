/**
 * New crew plan: a title, 1 to 4 events (the one it started from, plus any from search), when voting closes,
 * and which friends to invite. Votes start at 0.
 * With ?addTo=<plan id> it is "Add an event from Explore" for an open plan: pick one and it joins the vote.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventRow, Poster } from '@/components/event-card';
import { PersonAvatar } from '@/components/person-row';
import { Text } from '@/components/themed-text';
import { Button, Chip } from '@/components/ui';
import { fontFamilyFor } from '@/constants/fonts';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t, useI18n } from '@/i18n';
import { eventFacts, eventText, getEvent, getEvents, getTrendingRanked, onePerTitle, type EventItem } from '@/lib/api';
import { whenLine } from '@/lib/dates';
import { createPlan, getMyPeople } from '@/lib/social';
import { addPlanOption } from '@/lib/circle';
import { showFailure } from '@/lib/failure';
import { useConfirmLeave } from '@/hooks/use-confirm-leave';
import { useTheme } from '@/lib/theme';

const CLOSES = [
  { key: '3h', hours: 3 },
  { key: '1d', hours: 24 },
  { key: '3d', hours: 72 },
  { key: '1w', hours: 168 },
] as const;

/** An event to add to the plan: its picture, title, when and where, and a + button. */
function PickRow({ event, rank, onAdd }: { event: EventItem; rank?: number; onAdd: () => void }) {
  const p = useTheme();
  return (
    <Pressable
      onPress={onAdd}
      accessibilityRole="button"
      accessibilityLabel={`${t('plan.addOption')}: ${eventText(event).title}`}
      style={({ pressed }) => [styles.pick, { backgroundColor: p.card, borderColor: p.line, opacity: pressed ? 0.85 : 1 }]}>
      <Poster event={event} style={{ width: 56, height: 56, borderRadius: 12 }} rounded={false}>
        {rank ? (
          <View style={[styles.rank, { backgroundColor: p.ink }]}>
            <Text variant="caption" style={{ color: '#FFFFFF', fontWeight: 700, fontSize: 11 }} maxFontSizeMultiplier={1}>
              #{rank}
            </Text>
          </View>
        ) : null}
      </Poster>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {eventText(event).title}
        </Text>
        <Text variant="caption" color="muted" numberOfLines={1}>
          {[whenLine(event), eventFacts(event).venue].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <View style={[styles.addBtn, { backgroundColor: p.accent }]}>
        <SymbolView name="plus" tintColor={p.onAccent} size={16} />
      </View>
    </Pressable>
  );
}

export default function NewPlan() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { isRTL } = useI18n();
  const { event: startId, addTo } = useLocalSearchParams<{ event?: string; addTo?: string }>();
  const [title, setTitle] = useState('');
  const [options, setOptions] = useState<EventItem[]>([]);
  const [closes, setCloses] = useState<(typeof CLOSES)[number]['key']>('1d');
  const [invite, setInvite] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (startId) getEvent(startId).then((e) => e && setOptions([e]));
  }, [startId]);
  const { data: people } = useAsync(() => getMyPeople(), []);
  // Before typing: the top 3 trending events. While typing: matching upcoming events (after a short pause).
  const [term, setTerm] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setTerm(q.trim()), 250);
    return () => clearTimeout(id);
  }, [q]);
  const { data: top } = useAsync(async () => {
    const now = new Date();
    return (await getTrendingRanked({ from: now, to: new Date(now.getTime() + 30 * 86_400_000) }, 6)).map((r) => r.event);
  }, []);
  const { data: results, loading: searching } = useAsync(async () => {
    if (term.length < 2) return [];
    const now = new Date();
    return onePerTitle(await getEvents({ from: now, to: new Date(now.getTime() + 300 * 86_400_000), search: term, kinds: ['event'], limit: 30 })).slice(0, 8);
  }, [term]);
  const chosen = new Set(options.map((o) => o.id));
  const allowLeave = useConfirmLeave(!addTo && (!!title.trim() || invite.length > 0 || options.length > (startId ? 1 : 0)));
  const add = (e: EventItem) => {
    if (addTo) {
      addPlanOption(addTo, e.id).then(() => router.back(), showFailure);
      return;
    }
    setOptions((o) => [...o, e].slice(0, 4));
    setQ('');
    setTerm('');
  };

  const create = async () => {
    setBusy(true);
    try {
      const hours = CLOSES.find((c) => c.key === closes)!.hours;
      const id = await createPlan(title.trim() || t('plan.titlePlaceholder'), new Date(Date.now() + hours * 3_600_000), options.map((e) => ({ event_id: e.id, starts_at: e.starts_at })), invite);
      allowLeave();
      router.replace({ pathname: '/plans/[id]', params: { id } });
    } catch (e) {
      showFailure(e);
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = [styles.input, { backgroundColor: p.card, borderColor: p.line, color: p.text, textAlign: isRTL ? ('right' as const) : ('left' as const), fontFamily: fontFamilyFor(500, isRTL) }];
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: p.bg }}>
      <Stack.Screen options={{ title: addTo ? t('cir.addEvent') : t('plan.new') }} />
      <ScrollView contentContainerStyle={{ padding: Spacing.gutter, gap: 14, paddingBottom: 140 }} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
        {addTo ? null : (
        <>
        <View style={{ gap: 4 }}>
          <Text variant="section">{t('plan.nameLabel')}</Text>
          <Text variant="small" color="muted">
            {t('plan.nameHint')}
          </Text>
        </View>
        <TextInput keyboardAppearance={p.dark ? 'dark' : 'light'} value={title} onChangeText={setTitle} placeholder={t('plan.titlePlaceholder')} placeholderTextColor={p.nav} maxLength={80} accessibilityLabel={t('plan.title')} style={inputStyle} />

        <View style={{ gap: 4 }}>
          <Text variant="section">{t('plan.options')}</Text>
          <Text variant="small" color="muted">
            {t('plan.optionsHint')}
          </Text>
        </View>
        {options.map((e) => (
          <EventRow
            key={e.id}
            event={e}
            actions={[{ name: 'remove', label: t('plan.removeOption'), run: () => setOptions((o) => o.filter((x) => x.id !== e.id)) }]}
            right={
              <Pressable onPress={() => setOptions((o) => o.filter((x) => x.id !== e.id))} accessibilityRole="button" accessibilityLabel={t('plan.removeOption')} hitSlop={10}>
                <SymbolView name="xmark.circle.fill" tintColor={p.nav} size={22} />
              </Pressable>
            }
          />
        ))}
        </>
        )}
        {addTo || options.length < 4 ? (
          <View style={{ gap: 10 }}>
            <View style={[styles.search, { backgroundColor: p.card, borderColor: p.line }]}>
              <SymbolView name="magnifyingglass" tintColor={p.muted} size={17} />
              <TextInput
                keyboardAppearance={p.dark ? 'dark' : 'light'}
                value={q}
                onChangeText={setQ}
                placeholder={t('plan.searchEvents')}
                placeholderTextColor={p.nav}
                returnKeyType="search"
                clearButtonMode="while-editing"
                accessibilityLabel={t('plan.searchEvents')}
                style={{ flex: 1, minHeight: 48, color: p.text, fontSize: 16, textAlign: isRTL ? 'right' : 'left', fontFamily: fontFamilyFor(400, isRTL) }}
              />
            </View>
            <Text variant="eyebrow" color="muted">
              {(term.length >= 2 ? t('plan.results') : t('plan.topEvents')).toLocaleUpperCase()}
            </Text>
            {term.length >= 2 ? (
              searching ? (
                <Text variant="small" color="muted">
                  {t('plan.searching')}
                </Text>
              ) : results?.filter((e) => !chosen.has(e.id)).length ? (
                results.filter((e) => !chosen.has(e.id)).map((e) => <PickRow key={e.id} event={e} onAdd={() => add(e)} />)
              ) : (
                <Text variant="small" color="muted">
                  {t('search.empty', { q: term })}
                </Text>
              )
            ) : (
              (top ?? [])
                .filter((e) => !chosen.has(e.id))
                .slice(0, 3)
                .map((e, i) => <PickRow key={e.id} event={e} rank={i + 1} onAdd={() => add(e)} />)
            )}
          </View>
        ) : null}

        {addTo ? null : (
        <>
        <View style={{ gap: 4 }}>
          <Text variant="section">{t('plan.decideBy')}</Text>
          <Text variant="small" color="muted">
            {t('plan.decideBySub')}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CLOSES.map((c) => (
            <Chip key={c.key} label={t(`time.in${c.key}` as never)} selected={closes === c.key} onPress={() => setCloses(c.key)} />
          ))}
        </View>

        <Text variant="section">{t('plan.invite')}</Text>
        {people?.friends.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {people.friends.map((f) => {
              const on = invite.includes(f.id);
              return (
                <Pressable
                  key={f.id}
                  onPress={() => setInvite((list) => (on ? list.filter((x) => x !== f.id) : [...list, f.id]))}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  style={[styles.friend, { borderColor: on ? p.accent : p.line, backgroundColor: p.card }]}>
                  <PersonAvatar person={f} size={32} />
                  <Text variant="smallStrong">{f.name}</Text>
                  {on ? <SymbolView name="checkmark.circle.fill" tintColor={p.accentText} size={18} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : (
          <Button label={t('home.findFriends')} variant="ghost" icon="person.badge.plus" onPress={() => router.push('/friends')} />
        )}
        </>
        )}
      </ScrollView>
      {addTo ? null : (
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12, backgroundColor: p.bg, borderTopColor: p.line }]}>
        <Button label={t('plan.create')} onPress={create} loading={busy} disabled={!options.length} style={{ flex: 1 }} />
      </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, fontSize: 17 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 16, borderWidth: 1 },
  rank: { position: 'absolute', top: 4, start: 4, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 6 },
  addBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  friend: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 10, borderRadius: Radius.pill, borderWidth: 1.5 },
  footer: { position: 'absolute', start: 0, end: 0, bottom: 0, flexDirection: 'row', paddingHorizontal: Spacing.gutter, paddingTop: 12, borderTopWidth: 1 },
});
