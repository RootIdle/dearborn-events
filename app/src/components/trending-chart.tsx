import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Chip } from '@/components/chip';
import { EventArtwork } from '@/components/event-artwork';
import { SectionHeader } from '@/components/event-rail';
import { ThemedText } from '@/components/themed-text';
import { Brand, CardShadow, Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { eventText, getTrending, type EventItem } from '@/lib/api';
import { formatCardWhen, startOfDay } from '@/lib/dates';

type Range = 'week' | 'month';

/** "What's hot": a numbered Top 10 with a This week / This month toggle. */
export function TrendingChart({ refreshKey }: { refreshKey?: number }) {
  const theme = useTheme();
  const [range, setRange] = useState<Range>('week');
  const { data, loading } = useAsync(() => {
    const now = new Date();
    return getTrending({ from: now, to: startOfDay(now, range === 'week' ? 7 : 31) }, 10, 'chart');
  }, [range, refreshKey]);

  if (!loading && !data?.length) return null;

  return (
    <View style={styles.section}>
      <SectionHeader title={t('discover.trending')} subtitle={t('discover.trendingSub')} />
      <View style={styles.toggle}>
        <Chip label={t('discover.thisWeek')} selected={range === 'week'} onPress={() => setRange('week')} />
        <Chip label={t('discover.thisMonth')} selected={range === 'month'} onPress={() => setRange('month')} />
      </View>
      <View style={[styles.card, CardShadow, { backgroundColor: theme.surface }]}>
        {loading && !data ? <ActivityIndicator style={{ padding: Spacing.four }} /> : null}
        {data?.map((e, i) => (
          <View key={e.id}>
            {i > 0 ? <View style={[styles.divider, { backgroundColor: theme.border }]} /> : null}
            <RankRow event={e} rank={i + 1} />
          </View>
        ))}
      </View>
    </View>
  );
}

function RankRow({ event, rank }: { event: EventItem; rank: number }) {
  const theme = useTheme();
  const place = event.venue?.name ?? event.location_text?.split(',')[0] ?? null;
  const buzz = event.going + event.interested;
  const top = rank <= 3;

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/event/[id]', params: { id: event.id } })}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? theme.backgroundElement : 'transparent' }]}>
      <ThemedText numberOfLines={1} style={[styles.rank, { color: rank === 1 ? Brand.amber : top ? theme.tint : theme.textTertiary }]}>{rank}</ThemedText>
      <EventArtwork event={event} style={styles.thumb} iconSize={22} />
      <View style={styles.body}>
        <ThemedText style={styles.title} numberOfLines={3}>
          {eventText(event).title}
        </ThemedText>
        <ThemedText style={styles.meta} themeColor="textSecondary" numberOfLines={2}>
          {[formatCardWhen(event), place].filter(Boolean).join(' · ')}
        </ThemedText>
      </View>
      {buzz > 0 ? (
        <View style={[styles.buzz, { backgroundColor: theme.tintSoft }]}>
          <SymbolView name="flame.fill" tintColor={Brand.amber} size={12} />
          <ThemedText style={[styles.buzzText, { color: theme.tint }]}>{buzz}</ThemedText>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.three, paddingHorizontal: Spacing.three + 4 },
  toggle: { flexDirection: 'row', gap: Spacing.two },
  card: { borderRadius: Radius.xl, padding: Spacing.one },
  divider: { height: StyleSheet.hairlineWidth, marginStart: 114 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.two + 2, borderRadius: Radius.lg },
  // Fixed width keeps titles aligned from 1 to 10; wide enough that "10" never splits.
  rank: { width: 40, fontSize: 28, lineHeight: 34, fontWeight: 900, letterSpacing: -1, textAlign: 'center' },
  thumb: { width: 56, height: 56, borderRadius: Radius.md },
  body: { flex: 1, gap: 2 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: 700 },
  meta: { fontSize: 13, lineHeight: 17 },
  buzz: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.pill },
  buzzText: { fontSize: 12, fontWeight: 800 },
});
