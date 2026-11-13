/** Find friends by username, answer requests, and manage friends. Blocked people have their own screen. */
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { PersonRow } from '@/components/person-row';
import { Text } from '@/components/themed-text';
import { IconButton, StateMessage } from '@/components/ui';
import { fontFamilyFor } from '@/constants/fonts';
import { Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t, useI18n } from '@/i18n';
import { blockUser, getMyPeople, removeFriend, searchPeople, type Person, type Relation } from '@/lib/social';
import { attempt } from '@/lib/failure';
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
      { text: t('circle.block'), style: 'destructive', onPress: () => void attempt(blockUser(f.id)).then(refresh) },
      { text: t('common.cancel'), style: 'cancel' },
    ]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: p.bg }} contentContainerStyle={{ padding: Spacing.gutter, gap: 12, paddingBottom: Spacing.six }} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ title: t('circle.findFriends') }} />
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

function Section({ title }: { title: string }) {
  return (
    <View style={{ marginTop: 12 }}>
      <Text variant="section">{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, fontSize: 17 },
});
