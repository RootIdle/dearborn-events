/**
 * Under an event's title: Send to circle and the heart, side by side where everyone sees them.
 *   Send to circle  adds the event to one of your open plans, or starts a plan with it. Once it's in an open plan
 *                   it reads "In your plans" and opens the Circle.
 *   Heart           like the event; the number is how many people liked it.
 * Never shows who is going or who liked it. Reloads when you come back to the page.
 */
import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useRef } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { LikeButton } from '@/components/like-button';
import { Text } from '@/components/themed-text';
import { Radius } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { addPlanOption, getEventCircle } from '@/lib/circle';
import { showFailure } from '@/lib/failure';
import { startPlan } from '@/lib/social';
import { useTheme } from '@/lib/theme';

export function EventActions({ eventId, likes, canPlan }: { eventId: string; likes: number; canPlan: boolean }) {
  const p = useTheme();
  const { user } = useAuth();
  const { data, reload } = useAsync(() => getEventCircle(eventId), [eventId, user?.id ?? null]);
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

  const send = () => {
    if (!user) return router.push('/sign-in');
    if (data?.in_plan) return router.navigate('/circle');
    const plans = data?.open_plans ?? [];
    if (!plans.length) return startPlan(eventId);
    Alert.alert(t('cir.askCircle'), undefined, [
      ...plans.slice(0, 4).map((pl) => ({ text: t('cir.addTo', { title: pl.title }), onPress: () => void addPlanOption(pl.id, eventId).then(reload, showFailure) })),
      { text: t('cir.newPlan'), onPress: () => startPlan(eventId) },
      { text: t('common.cancel'), style: 'cancel' as const },
    ]);
  };

  const sent = !!data?.in_plan;
  return (
    <View style={styles.row}>
      {canPlan ? (
        <Pressable
          onPress={send}
          accessibilityRole="button"
          accessibilityHint={sent ? undefined : t('cir.sendHint')}
          style={({ pressed }) => [styles.send, { borderColor: p.accentText, backgroundColor: sent ? p.accent : 'transparent', opacity: pressed ? 0.85 : 1 }]}>
          <SymbolView name={sent ? 'checkmark.circle.fill' : 'paperplane.fill'} tintColor={sent ? p.onAccent : p.accentText} size={17} />
          <Text variant="bodyStrong" style={{ color: sent ? p.onAccent : p.accentText }} numberOfLines={1}>
            {sent ? t('cir.inPlans') : t('cir.sendCircle')}
          </Text>
        </Pressable>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      <View style={[styles.heart, { borderColor: p.line2, backgroundColor: p.card }]}>
        <LikeButton eventId={eventId} count={likes} size={20} alwaysCount />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  send: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: Radius.button, borderWidth: 1.5, paddingHorizontal: 12 },
  heart: { minHeight: 48, minWidth: 76, borderRadius: Radius.button, borderWidth: 1, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
});
