/**
 * Share a tip (HANDOFF §2.2), a sheet:
 *   Tip for    the event you opened it from, else the event on now (or starting soonest); Change picks another.
 *              Never chosen from your location: tips attach to an event, not to where you are.
 *   Category   Parking, Wait time, Crowd, Road & traffic, Weather, Sold out (Crowd also asks Quiet / Busy / Packed)
 *   Text       up to 120 characters with a live counter and a category example
 *   Post tip   needs 6+ letters. The server refuses curse words, insults, accusations, phone numbers, plates
 *              and @names before anything is saved, and limits how often you can post.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Poster } from '@/components/event-card';
import { Text } from '@/components/themed-text';
import { Skeleton } from '@/components/ui';
import { fontFamilyFor } from '@/constants/fonts';
import { CircleTokens } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useConfirmLeave } from '@/hooks/use-confirm-leave';
import { t, useI18n } from '@/i18n';
import { eventFacts, eventText, getEventsByIds, type EventItem } from '@/lib/api';
import { useCircleColors } from '@/lib/circle-theme';
import { whenLine } from '@/lib/dates';
import { showFailure } from '@/lib/failure';
import { getTipEventIds, postTip, TIP_CATEGORIES, TIP_ICON, tipPlaceholder, type CrowdLevel, type TipCategory } from '@/lib/pulse';

const T = CircleTokens;

export default function ShareTip() {
  const { event: from } = useLocalSearchParams<{ event?: string }>();
  const c = useCircleColors();
  const { isRTL } = useI18n();
  const insets = useSafeAreaInsets();
  const { data: events, loading } = useAsync(async () => {
    const ids = await getTipEventIds();
    const list = await getEventsByIds(ids);
    const order = new Map(ids.map((id, i) => [id, i]));
    return list.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  }, []);
  const [eventId, setEventId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [category, setCategory] = useState<TipCategory | null>(null);
  const [crowd, setCrowd] = useState<CrowdLevel | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  // Your pick; else the event it was opened from, if tips are open there; else the first one on now.
  const event = events?.find((e) => e.id === eventId) ?? events?.find((e) => e.id === from) ?? events?.[0] ?? null;
  const letters = text.replace(/\s/g, '').length;
  const ready = !!event && !!category && letters >= 6 && (category !== 'crowd' || !!crowd) && !busy;
  const allowLeave = useConfirmLeave(text.trim().length > 0 && !busy);

  const post = async () => {
    if (!ready || !event || !category) return;
    setBusy(true);
    try {
      await postTip(event.id, category, text.trim(), category === 'crowd' ? crowd : null);
      allowLeave();
      Alert.alert(t('cir.posted'));
      router.back();
    } catch (e) {
      showFailure(e);
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.surface }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.grabber, { backgroundColor: c.tint }]} />
      <View style={styles.top}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.topBtn}>
          <Text style={[T.type.body, { color: c.teal }]}>{t('common.cancel')}</Text>
        </Pressable>
        <Text style={[T.type.subtitle, { color: c.ink, fontWeight: 600, flex: 1, textAlign: 'center' }]} accessibilityRole="header" numberOfLines={1}>
          {t('cir.shareTitle')}
        </Text>
        <View style={styles.topBtn} />
      </View>

      <ScrollView contentContainerStyle={{ padding: T.space.s4, gap: T.space.s6, paddingBottom: insets.bottom + 100 }} keyboardShouldPersistTaps="handled">
        {/* Tip for */}
        <View style={{ gap: T.space.s2 }}>
          <Text style={[T.type.label, { color: c.inkMuted, fontWeight: 600, textTransform: 'uppercase' }]}>{t('cir.tipFor')}</Text>
          {loading && !events ? (
            <Skeleton height={72} radius={T.radius.md} />
          ) : !events?.length ? (
            <Text style={[T.type.body, { color: c.inkMuted }]}>{t('cir.noLive')}</Text>
          ) : (
            <>
              {event ? (
                <View style={[styles.eventRow, { backgroundColor: c.tint }]}>
                  <EventLine event={event} />
                  {events.length > 1 ? (
                    <Pressable onPress={() => setPicking((x) => !x)} accessibilityRole="button" accessibilityState={{ expanded: picking }} style={styles.change}>
                      <Text style={[T.type.caption, { color: c.teal, fontWeight: 600 }]}>{t('cir.change')}</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
              {picking ? (
                <View accessibilityRole="radiogroup" accessibilityLabel={t('cir.pickEvent')} style={{ gap: 6 }}>
                  {events.map((e) => (
                    <Pressable
                      key={e.id}
                      onPress={() => (setEventId(e.id), setPicking(false))}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: e.id === event?.id }}
                      style={[styles.eventRow, { borderWidth: 1, borderColor: e.id === event?.id ? c.teal : c.tint }]}>
                      <EventLine event={e} />
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </>
          )}
        </View>

        {/* Category */}
        <View style={{ gap: T.space.s2 }}>
          <Text style={[T.type.label, { color: c.inkMuted, fontWeight: 600, textTransform: 'uppercase' }]}>{t('cir.category')}</Text>
          <View style={styles.grid} accessibilityRole="radiogroup">
            {TIP_CATEGORIES.map((k) => {
              const on = category === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => setCategory(k)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={[styles.cat, { backgroundColor: on ? c.teal : c.tint, borderColor: on ? c.teal : c.tint }]}>
                  <SymbolView name={TIP_ICON[k]} tintColor={on ? c.onBrand : c.teal} size={22} />
                  <Text style={[T.type.caption, { color: on ? c.onBrand : c.ink, fontWeight: 600, textAlign: 'center' }]}>{t(`cir.cat.${k}` as never)}</Text>
                </Pressable>
              );
            })}
          </View>
          {category === 'crowd' ? (
            <View style={styles.crowd} accessibilityRole="radiogroup">
              {(['quiet', 'busy', 'packed'] as const).map((k) => {
                const on = crowd === k;
                return (
                  <Pressable key={k} onPress={() => setCrowd(k)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[styles.crowdBtn, { backgroundColor: on ? c.amber : c.tint }]}>
                    <Text style={[T.type.caption, { color: on ? T.onAmber : c.ink, fontWeight: 600 }]}>{t(`cir.crowdLevel.${k}` as never)}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>

        {/* Text */}
        <View style={{ gap: T.space.s2 }}>
          <TextInput
            keyboardAppearance={c === CircleTokens.dark ? 'dark' : 'light'}
            value={text}
            onChangeText={setText}
            maxLength={120}
            multiline
            placeholder={tipPlaceholder(category ?? 'parking')}
            placeholderTextColor={c.inkMuted}
            accessibilityLabel={t('cir.textLabel')}
            accessibilityHint={t('cir.charsLeft', { count: text.length })}
            style={[styles.input, T.type.body, { color: c.ink, borderColor: c.tint, textAlign: isRTL ? 'right' : 'left', fontFamily: fontFamilyFor(400, isRTL) }]}
          />
          <Text style={[T.type.caption, { color: text.length >= 110 ? c.teal : c.inkMuted, alignSelf: 'flex-end' }]} accessibilityLiveRegion="polite">
            {t('cir.charsLeft', { count: text.length })}
          </Text>
          <View style={[styles.note, { backgroundColor: c.tint }]}>
            <SymbolView name="hand.raised.fill" tintColor={c.teal} size={16} />
            <Text style={[T.type.caption, { color: c.ink, flex: 1 }]}>{t('cir.safety')}</Text>
          </View>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12, backgroundColor: c.surface, borderTopColor: c.tint }]}>
        <Pressable
          onPress={post}
          disabled={!ready}
          accessibilityRole="button"
          accessibilityState={{ disabled: !ready, busy }}
          style={({ pressed }) => [styles.post, { backgroundColor: ready ? c.teal : c.tint, opacity: pressed ? 0.85 : 1 }]}>
          <Text style={[T.type.body, { color: ready ? c.onBrand : c.inkMuted, fontWeight: 600 }]}>{t('cir.post')}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function EventLine({ event }: { event: EventItem }) {
  const c = useCircleColors();
  return (
    <>
      <Poster event={event} style={{ width: 44, height: 44, borderRadius: T.radius.sm }} rounded={false} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[T.type.body, { color: c.ink, fontWeight: 600 }]} numberOfLines={2}>
          {eventText(event).title}
        </Text>
        <Text style={[T.type.caption, { color: c.inkMuted }]} numberOfLines={1}>
          {[whenLine(event).split(' · ')[0], eventFacts(event).venue].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  grabber: { width: 40, height: 5, borderRadius: 3, alignSelf: 'center', marginTop: 8 },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 52 },
  topBtn: { minWidth: 72, minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  eventRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: T.radius.md, minHeight: 68 },
  change: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cat: { width: '31%', flexGrow: 1, minHeight: 76, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 8, borderRadius: T.radius.md, borderWidth: 1 },
  crowd: { flexDirection: 'row', gap: 8, marginTop: 4 },
  crowdBtn: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 999, paddingHorizontal: 8 },
  input: { minHeight: 96, borderWidth: 1, borderRadius: T.radius.md, padding: 14, textAlignVertical: 'top' },
  note: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', padding: 12, borderRadius: T.radius.sm },
  footer: { position: 'absolute', start: 0, end: 0, bottom: 0, paddingHorizontal: T.space.s4, paddingTop: 12, borderTopWidth: 1 },
  post: { minHeight: 52, borderRadius: T.radius.md, alignItems: 'center', justifyContent: 'center' },
});
