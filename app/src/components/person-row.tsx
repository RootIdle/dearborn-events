import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';

import { Text } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { t } from '@/i18n';
import { respondFriendRequest, sendFriendRequest, type Person, type Relation } from '@/lib/social';
import { showFailure } from '@/lib/failure';
import { useTheme } from '@/lib/theme';

/** A person's round photo, or their initial. */
export function PersonAvatar({ person, size = 40 }: { person: Pick<Person, 'name' | 'avatar_url'>; size?: number }) {
  const p = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: p.chip, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} accessibilityElementsHidden>
      {person.avatar_url ? (
        <Image source={person.avatar_url} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : (
        <Text variant="bodyStrong" style={{ fontSize: size * 0.4 }} maxFontSizeMultiplier={1}>
          {person.name.replace(/^@/, '').charAt(0).toUpperCase()}
        </Text>
      )}
    </View>
  );
}

/** One person with the action that fits: Add, Accept or Decline, or where things stand. */
export function PersonRow({ person, right, onPress }: { person: Person & { relation?: Relation }; right?: ReactNode; onPress?: () => void }) {
  const p = useTheme();
  const [relation, setRelation] = useState(person.relation);
  const action =
    right ??
    (relation === 'none' ? (
      <Button label={t('circle.add')} variant="inverse" onPress={() => sendFriendRequest(person.id).then(setRelation, showFailure)} style={styles.small} />
    ) : relation === 'incoming' ? (
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Button label={t('circle.accept')} variant="inverse" onPress={() => respondFriendRequest(person.id, true).then(() => setRelation('friend'), showFailure)} style={styles.small} />
        <Button label={t('circle.decline')} variant="secondary" onPress={() => respondFriendRequest(person.id, false).then(() => setRelation('none'), showFailure)} style={styles.small} />
      </View>
    ) : relation ? (
      <Text variant="smallStrong" color="muted">
        {relation === 'friend' ? t('circle.friends') : t('circle.requested')}
      </Text>
    ) : null);
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={[styles.row, { backgroundColor: p.card, borderColor: p.line }]}
      accessibilityRole={onPress ? 'button' : undefined}>
      <PersonAvatar person={person} />
      <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
        {person.name}
      </Text>
      {action}
    </Pressable>
  );
}

export function openPerson() {
  router.push('/friends');
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, borderWidth: 1, minHeight: 64 },
  small: { minHeight: 44, paddingHorizontal: 14 },
});
