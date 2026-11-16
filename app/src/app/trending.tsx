/**
 * Trending (docs/v2-spec 03, Trending.dc.html): Today, This weekend, This month. Ranked by saves and RSVPs, with
 * each event's movement since yesterday (up, down, new) and a Going toggle.
 */
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { openEvent, Poster, TrendRow } from '@/components/event-card';
import { Text } from '@/components/themed-text';
import { Skeleton, StateMessage } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t, useI18n } from '@/i18n';
import { eventFacts, eventText, getTrendingRanked } from '@/lib/api';
import { startOfDay, weekendRange, whenLine } from '@/lib/dates';
import { useSaved } from '@/lib/saved';
import { getFriendsGoing } from '@/lib/social';
import { photoOf } from '@/lib/photo';
import { useTheme } from '@/lib/theme';

type Range = 'today' | 'weekend' | 'month';

function rangeOf(r: Range) {
  const now = new Date();
  if (r === 'today') return { from: now, to: startOfDay(now, 1) };
  if (r === 'weekend') return weekendRange(now);
  return { from: now, to: new Date(now.getTime() + 30 * 86_400_000) };
}

export default function TrendingScreen() {
  const p = useTheme();
  const { lang } = useI18n();
  const [range, setRange] = useState<Range>('weekend');
  const { statuses, setStatus } = useSaved();
  const { data, loading, error, refreshing, refresh } = useAsync(async () => {
    const ranked = await getTrendingRanked(rangeOf(range), 20);
    const friends = await getFriendsGoing(ranked.map((r) => r.event.id));
    return { ranked, friends };
  }, [range, lang]);

  const first = data?.ranked[0];
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: p.bg }}
      contentContainerStyle={{ padding: Spacing.gutter, paddingBottom: Spacing.six, gap: 16 }}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.muted} />}>
      <View style={[styles.segment, { backgroundColor: p.card, borderColor: p.line }]} accessibilityRole="tablist">
        {(['today', 'weekend', 'month'] as Range[]).map((r) => (
          <Pressable
            key={r}
            onPress={() => setRange(r)}
            accessibilityRole="tab"
            accessibilityState={{ selected: range === r }}
            style={[styles.segmentItem, range === r && { backgroundColor: p.activeBg }]}>
            <Text variant="smallStrong" style={{ color: range === r ? p.activeText : p.muted, fontSize: 13 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.3}>
              {t(`trending.${r}`)}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading && !data ? (
        <>
          <Skeleton height={190} radius={Radius.xl} />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={76} />
          ))}
        </>
      ) : error && !data ? (
        <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={refresh} icon="wifi.exclamationmark" />
      ) : !first ? (
        <StateMessage title={t('trending.empty')} />
      ) : (
        <>
          <Pressable onPress={() => openEvent(first.event.id)} accessibilityRole="button" accessibilityLabel={`#1. ${eventText(first.event).title}`}>
            <Poster event={first.event} style={{ minHeight: 190, borderRadius: Radius.xl }} rounded={false}>
              <View style={[styles.first, !!photoOf(first.event) && { backgroundColor: 'rgba(11,16,32,0.6)' }]}>
                <Text variant="display" style={{ color: photoOf(first.event) ? '#FFFFFF' : p.ink, fontSize: 64, lineHeight: 64 }} maxFontSizeMultiplier={1}>
                  01
                </Text>
                <View style={{ gap: 4 }}>
                  <Text variant="title" style={{ color: photoOf(first.event) ? '#FFFFFF' : p.ink }} numberOfLines={2}>
                    {eventText(first.event).title}
                  </Text>
                  <Text variant="smallStrong" style={{ color: photoOf(first.event) ? '#FFFFFF' : p.ink }} numberOfLines={2}>
                    {[whenLine(first.event).split(' · ')[0], eventFacts(first.event).venue, data!.friends.get(first.event.id)?.count ? t('ev.friendsGoing', { count: data!.friends.get(first.event.id)!.count }) : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
              </View>
            </Poster>
          </Pressable>
          <View>
            {data!.ranked.slice(1).map((r) => {
              const going = statuses.get(r.event.id) === 'going';
              return (
                <TrendRow
                  key={r.event.id}
                  event={r.event}
                  rank={r.rank}
                  prevRank={r.prevRank}
                  friends={data!.friends.get(r.event.id)}
                  right={
                    <Pressable
                      onPress={() => setStatus(r.event.id, going ? null : 'going')}
                      accessibilityRole="button"
                      accessibilityState={{ selected: going }}
                      accessibilityLabel={going ? t('ev.youreGoing') : t('ev.going')}
                      style={[styles.going, { backgroundColor: going ? p.accent : p.chip }]}>
                      {going ? <SymbolView name="checkmark" tintColor={p.onAccent} size={12} /> : null}
                      <Text variant="caption" style={{ color: going ? p.onAccent : p.text, fontWeight: 700 }} maxFontSizeMultiplier={1.4}>
                        {going ? t('ev.youreGoing') : t('event.going')}
                      </Text>
                    </Pressable>
                  }
                />
              );
            })}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  segment: { flexDirection: 'row', padding: 4, borderRadius: 16, borderWidth: 1 },
  segmentItem: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  first: { flex: 1, padding: 20, justifyContent: 'space-between', gap: 24 },
  going: { minHeight: 44, minWidth: 64, paddingHorizontal: 12, borderRadius: 22, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center' },
});
