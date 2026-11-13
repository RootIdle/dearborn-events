/**
 * A Dearborn Pulse tip: category tile (amber for the top tip), category, the tip, "place · time ago", the confirm
 * line ("New tip" under 3 confirmations), and Still true / Not anymore. Tapping your answer again takes it back.
 * The ••• menu: delete (your own tip), or report the tip, report or block whoever posted it (never shown who).
 */
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/themed-text';
import { CircleTokens } from '@/constants/theme';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useCircleColors } from '@/lib/circle-theme';
import { showFailure } from '@/lib/failure';
import { blockTipAuthor, deleteTip, reportContent, reportTipAuthor, timeAgo, TIP_ICON, voteTip, type ContentReason, type Tip } from '@/lib/pulse';

const T = CircleTokens;

/** Pick a reason, then report. */
export function askReason(onPick: (r: ContentReason) => void) {
  const reasons: ContentReason[] = ['spam', 'harassment', 'inappropriate', 'false', 'other'];
  Alert.alert(t('cir.reasonTitle'), undefined, [
    ...reasons.map((r) => ({ text: t(`cir.reasons.${r === 'other' ? 'else' : r}` as never), onPress: () => onPick(r) })),
    { text: t('common.cancel'), style: 'cancel' as const },
  ]);
}

export function TipCard({ tip: initial, top = false, showPlace = true, onRemoved }: { tip: Tip; top?: boolean; showPlace?: boolean; onRemoved?: () => void }) {
  const c = useCircleColors();
  const { user } = useAuth();
  const [tip, setTip] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  if (gone) return null;

  const vote = async (v: 'yes' | 'no') => {
    if (!user) return router.push('/sign-in');
    if (busy) return;
    setBusy(true);
    try {
      setTip(await voteTip(tip, v));
    } catch (e) {
      showFailure(e);
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    setGone(true);
    onRemoved?.();
  };

  const more = () => {
    if (tip.mine) {
      Alert.alert(t('cir.deleteTip'), undefined, [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('cir.deleteTip'), style: 'destructive', onPress: () => void deleteTip(tip.id).then(remove, showFailure) },
      ]);
      return;
    }
    if (!user) return router.push('/sign-in');
    Alert.alert(t('cir.tipMore'), undefined, [
      { text: t('cir.reportTip'), onPress: () => askReason((r) => void reportContent('tip', tip.id, r).then(() => Alert.alert(t('cir.reportThanks')), showFailure)) },
      { text: t('cir.reportPerson'), onPress: () => askReason((r) => void reportTipAuthor(tip.id, r).then(() => Alert.alert(t('cir.reportThanks')), showFailure)) },
      {
        text: t('cir.blockAuthor'),
        style: 'destructive',
        onPress: () =>
          Alert.alert(t('cir.blockAuthor'), t('cir.blockAuthorMsg'), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('circle.block'), style: 'destructive', onPress: () => void blockTipAuthor(tip.id).then(remove, showFailure) },
          ]),
      },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  const label = [t(`cir.cat.${tip.category}` as never), tip.crowd_level ? t(`cir.crowdLevel.${tip.crowd_level}` as never) : null].filter(Boolean).join(' · ');
  const where = [showPlace ? tip.place : tip.venue, timeAgo(tip.created_at)].filter(Boolean).join(' · ');
  const confirm = tip.confirmed ? t('cir.confirmedBy', { count: tip.yes ?? 3 }) : t('cir.newTip');

  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.tint }]}>
      <View style={styles.head}>
        <View style={[styles.tile, { backgroundColor: top ? c.amber : c.tint }]} accessibilityElementsHidden importantForAccessibility="no">
          <SymbolView name={TIP_ICON[tip.category]} tintColor={top ? T.onAmber : c.teal} size={20} />
        </View>
        <View style={{ flex: 1, gap: 4 }} accessible accessibilityLabel={`${label}. ${tip.body}. ${where}. ${confirm}`}>
          <Text style={[T.type.label, { color: c.inkMuted, fontWeight: 600, textTransform: 'uppercase' }]} maxFontSizeMultiplier={1.4}>
            {label}
          </Text>
          <Text style={[T.type.body, { color: c.ink }]}>{tip.body}</Text>
          <Text style={[T.type.caption, { color: c.inkMuted }]} numberOfLines={2}>
            {where}
          </Text>
          <Text style={[T.type.caption, { color: tip.confirmed ? c.teal : c.inkMuted, fontWeight: 600 }]}>{confirm}</Text>
        </View>
        <Pressable onPress={more} accessibilityRole="button" accessibilityLabel={t('cir.tipMore')} hitSlop={4} style={styles.more}>
          <SymbolView name="ellipsis" tintColor={c.inkMuted} size={18} />
        </Pressable>
      </View>
      {tip.mine ? null : (
        <View style={styles.votes}>
          {(['yes', 'no'] as const).map((v) => {
            const on = tip.my_vote === v;
            return (
              <Pressable
                key={v}
                onPress={() => vote(v)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled: busy }}
                style={({ pressed }) => [
                  styles.pill,
                  { borderColor: on ? c.teal : c.tint, backgroundColor: on ? c.teal : c.tint, opacity: pressed ? 0.8 : 1 },
                ]}>
                <SymbolView name={v === 'yes' ? 'checkmark' : 'xmark'} tintColor={on ? c.onBrand : c.ink} size={13} />
                <Text style={[T.type.caption, { color: on ? c.onBrand : c.ink, fontWeight: 600 }]} numberOfLines={1}>
                  {v === 'yes' ? t('cir.stillTrue') : t('cir.notAnymore')}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: T.space.s4, borderRadius: T.radius.md, borderWidth: 1, gap: 12 },
  head: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  tile: { width: 44, height: 44, borderRadius: T.radius.sm, alignItems: 'center', justifyContent: 'center' },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginTop: -10, marginEnd: -10 },
  votes: { flexDirection: 'row', gap: 8 },
  pill: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1 },
});
