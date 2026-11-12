/** Find friends by username, answer requests, and manage friends and blocked people. */
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { PersonRow } from '@/components/person-row';
import { Text } from '@/components/themed-text';
import { Button, StateMessage } from '@/components/ui';
import { fontFamilyFor } from '@/constants/fonts';
import { Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t, useI18n } from '@/i18n';
import { blockUser, getMyPeople, removeFriend, searchPeople, unblockUser, type Person, type Relation } from '@/lib/social';
import { useTheme } from '@/lib/theme';

export default function Friends() {
  const p = useTheme();
  const { isRTL } = useI18n();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<(Person & { relation: Relation })[]>([]);
  const { data, refresh } = useAsync(() => getMyPeople(), []);
  useEffect(() => {
    const id = setTimeout(() => searchPeople(q).then(setFound).catch(() => setFound([])), 250);
    return () => clearTimeout(id);
  }, [q]);

  const manage = (f: Person) =>
    Alert.alert(f.name, undefined, [
      { text: t('circle.remove'), onPress: () => void removeFriend(f.id).then(refresh) },
      { text: t('circle.block'), style: 'destructive', onPress: () => void blockUser(f.id).then(refresh) },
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
      {found.map((person) => (
        <PersonRow key={person.id} person={person} />
      ))}

      {data?.incoming.length ? <Section title={t('circle.requests')} /> : null}
      {data?.incoming.map((person) => <PersonRow key={person.id} person={{ ...person, relation: 'incoming' }} />)}

      <Section title={t('circle.friends')} />
      {data?.friends.length ? (
        data.friends.map((f) => <PersonRow key={f.id} person={f} onPress={() => manage(f)} right={<Text variant="caption" color="muted">···</Text>} />)
      ) : (
        <StateMessage title={t('home.circleEmpty')} icon="person.2" />
      )}

      {data?.outgoing.length ? <Section title={t('circle.requested')} /> : null}
      {data?.outgoing.map((person) => <PersonRow key={person.id} person={{ ...person, relation: 'requested' }} />)}

      {data?.blocked.length ? <Section title={t('circle.block')} /> : null}
      {data?.blocked.map((person) => (
        <PersonRow key={person.id} person={person} right={<Button label={t('circle.unblock')} variant="secondary" onPress={() => unblockUser(person.id).then(refresh)} style={{ minHeight: 40, paddingHorizontal: 14 }} />} />
      ))}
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
