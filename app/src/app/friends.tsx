/**
 * Your circle: share your invite link, find people by username, answer requests, and manage your circle
 * (up to 25 people; remove, report or block). Blocked people have their own screen.
 */
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { PersonRow } from '@/components/person-row';
import { Text } from '@/components/themed-text';
import { IconButton, StateMessage } from '@/components/ui';
import { fontFamilyFor } from '@/constants/fonts';
import { CircleTokens, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t, useI18n } from '@/i18n';
import { blockUser, getMyPeople, removeFriend, searchPeople, type Person, type Relation } from '@/lib/social';
import { attempt, showFailure } from '@/lib/failure';
import { askReason } from '@/components/pulse-card';
import { CIRCLE_MAX, reportContent, shareInvite } from '@/lib/pulse';
import { useCircleColors } from '@/lib/circle-theme';
import { useTheme } from '@/lib/theme';

export default function Friends() {
  const p = useTheme();
  const { isRTL } = useI18n();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ q: string; list: (Person & { relation: Relation })[] }>({ q: '', list: [] });
  const { data, error, refresh } = useAsync(() => getMyPeople(), []);
  useEffect(() => {
    const id = setTimeout(() => searchPeople(q).then((list) => setFound({ q, list }), () => setFound({ q, list: [] })), 250);
    return () => clearTimeout(id);
  }, [q]);
  const term = q.trim();

  const manage = (f: Person) =>
    Alert.alert(f.name, undefined, [
      { text: t('circle.remove'), onPress: () => void attempt(removeFriend(f.id)).then(refresh) },
      { text: t('circle.report'), onPress: () => askReason((r) => void reportContent('user', f.id, r).then(() => Alert.alert(t('cir.reportThanks')), showFailure)) },
      { text: t('circle.block'), style: 'destructive', onPress: () => void attempt(blockUser(f.id)).then(refresh) },
      { text: t('common.cancel'), style: 'cancel' },
    ]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: p.bg }} contentContainerStyle={{ padding: Spacing.gutter, gap: 12, paddingBottom: Spacing.six }} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ title: t('cir.yourCircle') }} />
      <InviteCard size={data?.friends.length ?? 0} />
      <TextInput
        keyboardAppearance={p.dark ? 'dark' : 'light'}
        value={q}
        onChangeText={setQ}
        placeholder={t('circle.searchPlaceholder')}
        placeholderTextColor={p.nav}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={t('circle.searchPlaceholder')}
        style={[styles.input, { backgroundColor: p.card, borderColor: p.line, color: p.text, textAlign: isRTL ? 'right' : 'left', fontFamily: fontFamilyFor(400, isRTL) }]}
      />
      {found.list.map((person) => (
        <PersonRow key={person.id} person={person} />
      ))}
      {term.length >= 2 && found.q === q && !found.list.length ? (
        <Text variant="small" color="muted">
          {t('circle.noneFound', { q: term })}
        </Text>
      ) : null}
      {error && !data ? <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={refresh} icon="wifi.exclamationmark" /> : null}

      {data?.incoming.length ? <Section title={t('circle.requests')} /> : null}
      {data?.incoming.map((person) => <PersonRow key={person.id} person={{ ...person, relation: 'incoming' }} />)}

      <Section title={t('circle.friends')} />
      {data?.friends.length ? (
        data.friends.map((f) => <PersonRow key={f.id} person={f} right={<IconButton icon="ellipsis" label={t('social.moreFor', { name: f.name })} tone="plain" onPress={() => manage(f)} />} />)
      ) : (
        <StateMessage title={t('home.circleEmpty')} icon="person.2" />
      )}

      {data?.outgoing.length ? <Section title={t('circle.requested')} /> : null}
      {data?.outgoing.map((person) => <PersonRow key={person.id} person={{ ...person, relation: 'requested' }} />)}

    </ScrollView>
  );
}

function InviteCard({ size }: { size: number }) {
  const c = useCircleColors();
  const full = size >= CIRCLE_MAX;
  return (
    <View style={[styles.invite, { backgroundColor: c.tint }]}>
      <Text style={[CircleTokens.type.caption, { color: c.inkMuted }]}>{t('cir.size', { count: size })}</Text>
      <Text style={[CircleTokens.type.caption, { color: c.ink }]}>{full ? t('cir.err.fullMine') : t('cir.inviteNote')}</Text>
      {full ? null : (
        <Pressable onPress={() => shareInvite().catch(showFailure)} accessibilityRole="button" style={({ pressed }) => [styles.inviteBtn, { backgroundColor: c.teal, opacity: pressed ? 0.85 : 1 }]}>
          <SymbolView name="square.and.arrow.up" tintColor={c.onBrand} size={16} />
          <Text style={[CircleTokens.type.body, { color: c.onBrand, fontWeight: 600 }]}>{t('cir.invite')}</Text>
        </Pressable>
      )}
    </View>
  );
}

function Section({ title }: { title: string }) {
  return (
    <View style={{ marginTop: 12 }}>
      <Text variant="section">{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  invite: { padding: 16, borderRadius: 16, gap: 8 },
  inviteBtn: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 16, marginTop: 4 },
  input: { minHeight: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, fontSize: 17 },
});
