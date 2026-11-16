/**
 * An invite link (exploredearborn.com/i/<code>, or exploredearborn://i/<code> from the web page): who sent it,
 * and Join. Joining makes you part of each other's circle (they asked by sharing it, you accept by joining).
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PersonAvatar } from '@/components/person-row';
import { Text } from '@/components/themed-text';
import { Skeleton } from '@/components/ui';
import { CircleTokens } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useCircleColors } from '@/lib/circle-theme';
import { showFailure } from '@/lib/failure';
import { acceptInvite, getInvite } from '@/lib/circle';

const T = CircleTokens;

export default function Invite() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const c = useCircleColors();
  const { user } = useAuth();
  const { data, loading } = useAsync(() => getInvite(code), [code, user?.id ?? null]);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const join = async () => {
    if (!user) return router.push('/sign-in');
    setBusy(true);
    try {
      await acceptInvite(code);
      setDone(true);
    } catch (e) {
      showFailure(e);
    } finally {
      setBusy(false);
    }
  };

  const message = !data?.valid
    ? t('cir.err.inviteInvalid')
    : data.is_me
      ? t('cir.inviteYours')
      : done
        ? t('cir.joined')
        : data.friends
          ? t('cir.alreadyFriends')
          : t('cir.inviteBody');
  const canJoin = !!data?.valid && !data.is_me && !data.friends && !done;

  return (
    <View style={[styles.page, { backgroundColor: c.surface }]}>
      {loading && !data ? (
        <Skeleton height={240} radius={T.radius.md} />
      ) : (
        <>
          {data?.person ? <PersonAvatar person={data.person} size={88} /> : null}
          {data?.person && data.valid && !data.is_me ? (
            <Text style={[T.type.title, { color: c.ink, fontWeight: 600, textAlign: 'center' }]} accessibilityRole="header">
              {t('cir.inviteTitle', { name: data.person.username ?? '' })}
            </Text>
          ) : null}
          <Text style={[T.type.body, { color: c.inkMuted, textAlign: 'center' }]}>{message}</Text>
          {canJoin ? (
            <Pressable onPress={join} disabled={busy} accessibilityRole="button" accessibilityState={{ busy }} style={({ pressed }) => [styles.btn, { backgroundColor: c.teal, opacity: pressed || busy ? 0.8 : 1 }]}>
              <Text style={[T.type.body, { color: c.onBrand, fontWeight: 600 }]}>{user ? t('cir.joinCircle') : t('me.signIn')}</Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => router.navigate('/circle')} accessibilityRole="button" style={({ pressed }) => [styles.btn, { backgroundColor: c.tint, opacity: pressed ? 0.8 : 1 }]}>
              <Text style={[T.type.body, { color: c.ink, fontWeight: 600 }]}>{t('cir.title')}</Text>
            </Pressable>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, padding: T.space.s6, gap: T.space.s4, alignItems: 'center', justifyContent: 'center' },
  btn: { alignSelf: 'stretch', minHeight: 52, borderRadius: T.radius.md, alignItems: 'center', justifyContent: 'center', marginTop: T.space.s2 },
});
