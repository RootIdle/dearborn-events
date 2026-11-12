/**
 * New crew plan: a title, 1 to 3 events (the one it started from, plus any from search), when voting closes,
 * and which friends to invite. Votes start at 0.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventRow } from '@/components/event-card';
import { PersonAvatar } from '@/components/person-row';
import { Text } from '@/components/themed-text';
import { Button, Chip } from '@/components/ui';
import { fontFamilyFor } from '@/constants/fonts';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t, useI18n } from '@/i18n';
import { getEvent, getEvents, type EventItem } from '@/lib/api';
import { createPlan, getMyPeople } from '@/lib/social';
import { useTheme } from '@/lib/theme';

const CLOSES = [
  { key: '3h', hours: 3 },
  { key: '1d', hours: 24 },
  { key: '3d', hours: 72 },
  { key: '1w', hours: 168 },
] as const;

export default function NewPlan() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { isRTL } = useI18n();
  const { event: startId } = useLocalSearchParams<{ event?: string }>();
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
  const { data: results } = useAsync(async () => {
    if (q.trim().length < 2) return [];
    const now = new Date();
    return getEvents({ from: now, to: new Date(now.getTime() + 120 * 86_400_000), search: q.trim(), kinds: ['event'], limit: 8 });
  }, [q]);

  const create = async () => {
    setBusy(true);
    try {
      const hours = CLOSES.find((c) => c.key === closes)!.hours;
      const id = await createPlan(title.trim() || t('plan.titlePlaceholder'), new Date(Date.now() + hours * 3_600_000), options.map((e) => ({ event_id: e.id, starts_at: e.starts_at })), invite);
      router.replace({ pathname: '/plans/[id]', params: { id } });
    } catch (e) {
      Alert.alert(t('states.loadError'), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = [styles.input, { backgroundColor: p.card, borderColor: p.line, color: p.text, textAlign: isRTL ? ('right' as const) : ('left' as const), fontFamily: fontFamilyFor(500, isRTL) }];
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: p.bg }}>
      <Stack.Screen options={{ title: t('plan.new') }} />
      <ScrollView contentContainerStyle={{ padding: Spacing.gutter, gap: 14, paddingBottom: 140 }} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
        <TextInput keyboardAppearance={p.dark ? 'dark' : 'light'} value={title} onChangeText={setTitle} placeholder={t('plan.titlePlaceholder')} placeholderTextColor={p.nav} maxLength={80} accessibilityLabel={t('plan.title')} style={inputStyle} />

        <Text variant="section">{t('plan.options')}</Text>
        {options.map((e) => (
          <EventRow
            key={e.id}
            event={e}
            right={
              <Pressable onPress={() => setOptions((o) => o.filter((x) => x.id !== e.id))} accessibilityRole="button" accessibilityLabel={t('circle.remove')} hitSlop={10}>
                <SymbolView name="xmark.circle.fill" tintColor={p.nav} size={22} />
              </Pressable>
            }
          />
        ))}
        {options.length < 3 ? (
          <View style={{ gap: 10 }}>
            <TextInput keyboardAppearance={p.dark ? 'dark' : 'light'} value={q} onChangeText={setQ} placeholder={t('plan.addOption')} placeholderTextColor={p.nav} accessibilityLabel={t('plan.addOption')} style={inputStyle} />
            {(results ?? [])
              .filter((e) => !options.some((o) => o.id === e.id))
              .slice(0, 5)
              .map((e) => (
                <Pressable
                  key={e.id}
                  onPress={() => {
                    setOptions((o) => [...o, e].slice(0, 3));
                    setQ('');
                  }}
                  accessibilityRole="button"
                  style={[styles.result, { borderColor: p.line }]}>
                  <SymbolView name="plus.circle.fill" tintColor={p.accentText} size={20} />
                  <Text variant="small" style={{ flex: 1 }} numberOfLines={1}>
                    {e.title}
                  </Text>
                </Pressable>
              ))}
          </View>
        ) : null}

        <Text variant="section">{t('plan.closesAt')}</Text>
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
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12, backgroundColor: p.bg, borderTopColor: p.line }]}>
        <Button label={t('plan.create')} onPress={create} loading={busy} disabled={!options.length} style={{ flex: 1 }} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, fontSize: 17 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1 },
  friend: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 10, borderRadius: Radius.pill, borderWidth: 1.5 },
  footer: { position: 'absolute', start: 0, end: 0, bottom: 0, flexDirection: 'row', paddingHorizontal: Spacing.gutter, paddingTop: 12, borderTopWidth: 1 },
});
