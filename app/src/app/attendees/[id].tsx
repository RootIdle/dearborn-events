import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert, FlatList, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar-stack';
import { ThemedText } from '@/components/themed-text';
import { Brand, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { blockAttendee, getAttendees, getEvent, reportAttendee, toggleAttendeeHeart, type Attendee, type ReportReason } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** Everyone going who shows on lists: send a heart to say hi, or report / block someone. */
export default function AttendeesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const { user } = useAuth();
  const { data, loading } = useAsync(async () => {
    const [event, people] = await Promise.all([getEvent(id), getAttendees(id, 100)]);
    return { going: event?.going ?? people.length, people };
  }, [id, user?.id ?? null]);
  // Hearts flip right away (and go back if the server says no); blocked people leave the list at once.
  const [hearts, setHearts] = useState<Record<string, { hearted: boolean; hearts: number }>>({});
  const [gone, setGone] = useState<Set<string>>(() => new Set());
  const people: Attendee[] = (data?.people ?? [])
    .filter((p) => !p.person || !gone.has(p.person))
    .map((p) => (p.person && hearts[p.person] ? { ...p, ...hearts[p.person] } : p));

  const hidden = data ? Math.max(0, data.going - people.length) : 0;
  const me = people.find((p) => p.is_me);

  // Relative to what the server sent, so flipping back and forth always lands on the right count.
  const setHeart = (person: string, on: boolean) => {
    const base = data?.people.find((x) => x.person === person);
    if (!base) return;
    const diff = Number(on) - Number(!!base.hearted);
    setHearts((h) => ({ ...h, [person]: { hearted: on, hearts: Math.max(0, (base.hearts ?? 0) + diff) } }));
  };

  const heart = async (p: Attendee) => {
    if (!p.person) return;
    if (!user) {
      Alert.alert(t('attendees.signInToHeart'), t('attendees.signInToHeartMsg'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('attendees.signIn'), onPress: () => router.push('/sign-in') },
      ]);
      return;
    }
    const on = !p.hearted;
    setHeart(p.person, on);
    try {
      const now = await toggleAttendeeHeart(id, p.person);
      if (now !== on) setHeart(p.person, now);
    } catch {
      setHeart(p.person, !on);
      Alert.alert(t('attendees.failed'));
    }
  };

  const report = async (p: Attendee, reason: ReportReason) => {
    try {
      await reportAttendee(id, p.person!, reason);
      Alert.alert(t('attendees.reported'));
    } catch {
      Alert.alert(t('attendees.failed'));
    }
  };

  const block = (p: Attendee) =>
    Alert.alert(t('attendees.blockTitle', { name: p.name }), t('attendees.blockMsg'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('attendees.block', { name: p.name }),
        style: 'destructive',
        onPress: async () => {
          try {
            await blockAttendee(id, p.person!);
            setGone((g) => new Set(g).add(p.person!));
          } catch {
            Alert.alert(t('attendees.failed'));
          }
        },
      },
    ]);

  const more = (p: Attendee) => {
    if (!p.person) return;
    if (!user) return heart(p); // same sign-in prompt
    const options = [
      ...(p.avatar_url ? [{ label: t('attendees.reportPhoto'), run: () => report(p, 'photo') }] : []),
      { label: t('attendees.reportName'), run: () => report(p, 'name') },
      { label: t('attendees.reportSpam'), run: () => report(p, 'spam') },
      { label: t('attendees.block', { name: p.name }), run: () => block(p), destructive: true },
    ];
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: p.name,
          options: [...options.map((o) => o.label), t('common.cancel')],
          cancelButtonIndex: options.length,
          destructiveButtonIndex: options.length - 1,
        },
        (i) => options[i]?.run(),
      );
    } else {
      Alert.alert(p.name, undefined, [
        ...options.map((o) => ({ text: o.label, style: o.destructive ? ('destructive' as const) : undefined, onPress: o.run })),
        { text: t('common.cancel'), style: 'cancel' as const },
      ]);
    }
  };

  return (
    <FlatList
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      data={people}
      keyExtractor={(p, i) => p.person ?? `${p.name}-${i}`}
      ListHeaderComponent={
        data ? (
          <View style={[styles.header, { backgroundColor: theme.tintSoft }]}>
            <View style={styles.headerFaces}>
              {people.slice(0, 5).map((p, i) => (
                <View key={p.person ?? i} style={{ marginStart: i === 0 ? 0 : -14, zIndex: 10 - i }}>
                  <Avatar person={p} size={40} ring={theme.tintSoft} />
                </View>
              ))}
            </View>
            <ThemedText style={styles.headerCount}>{t('event.goingCount', { count: data.going })}</ThemedText>
            <ThemedText style={styles.headerSub} themeColor="textSecondary">
              {me && (me.hearts ?? 0) > 0 ? t('attendees.heartsOnYou', { count: me.hearts ?? 0 }) : t('attendees.vibe')}
            </ThemedText>
          </View>
        ) : undefined
      }
      renderItem={({ item }) => (
        <View style={styles.row}>
          <LinearGradient colors={[Brand.amber, Brand.like]} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={styles.ring}>
            <View style={[styles.ringGap, { backgroundColor: theme.background }]}>
              <Avatar person={item} size={44} />
            </View>
          </LinearGradient>
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText style={styles.name} numberOfLines={1}>
              {item.is_me ? `@${item.name} ${t('attendees.you')}` : `@${item.name}`}
            </ThemedText>
            {item.is_me ? (
              <ThemedText style={styles.sub} themeColor="textSecondary">
                {(item.hearts ?? 0) > 0 ? t('attendees.heartsOnYou', { count: item.hearts ?? 0 }) : t('attendees.noHeartsYet')}
              </ThemedText>
            ) : null}
          </View>
          {!item.is_me && item.person ? (
            <>
              <Pressable
                onPress={() => heart(item)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={item.hearted ? t('attendees.unheart', { name: item.name }) : t('attendees.heart', { name: item.name })}
                style={({ pressed }) => [
                  styles.heartBtn,
                  { backgroundColor: item.hearted ? Brand.like : theme.backgroundElement, transform: [{ scale: pressed ? 0.9 : 1 }] },
                ]}>
                <SymbolView name={item.hearted ? 'heart.fill' : 'heart'} tintColor={item.hearted ? '#fff' : theme.text} size={16} />
                {(item.hearts ?? 0) > 0 ? (
                  <ThemedText style={[styles.heartCount, { color: item.hearted ? '#fff' : theme.text }]}>{item.hearts}</ThemedText>
                ) : null}
              </Pressable>
              <Pressable onPress={() => more(item)} hitSlop={10} accessibilityLabel={t('attendees.more', { name: item.name })} style={styles.moreBtn}>
                <SymbolView name="ellipsis" tintColor={theme.textTertiary} size={16} />
              </Pressable>
            </>
          ) : null}
        </View>
      )}
      ListEmptyComponent={loading ? <ActivityIndicator style={{ marginTop: Spacing.five }} /> : undefined}
      ListFooterComponent={
        hidden > 0 ? (
          <ThemedText style={styles.footer} themeColor="textTertiary">
            {t('attendees.hidden', { count: hidden })}
          </ThemedText>
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, paddingBottom: Spacing.six },
  header: { alignItems: 'center', gap: 4, borderRadius: 24, paddingVertical: Spacing.four, paddingHorizontal: Spacing.three, marginBottom: Spacing.three },
  headerFaces: { flexDirection: 'row', marginBottom: Spacing.two },
  headerCount: { fontSize: 24, lineHeight: 29, fontWeight: 800, letterSpacing: -0.4 },
  headerSub: { fontSize: 14, lineHeight: 19, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two },
  ring: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  ringGap: { width: 47, height: 47, borderRadius: 23.5, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 17, lineHeight: 22, fontWeight: 600 },
  sub: { fontSize: 13, lineHeight: 17 },
  heartBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 36, minWidth: 36, paddingHorizontal: 10, borderRadius: 18, justifyContent: 'center' },
  heartCount: { fontSize: 14, lineHeight: 18, fontWeight: 700 },
  moreBtn: { width: 28, alignItems: 'center' },
  footer: { fontSize: 14, marginTop: Spacing.three, textAlign: 'center' },
});
