import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import type { ReactElement } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand, CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t, type TKey } from '@/i18n';
import { eventText, type EventItem } from '@/lib/api';
import { dateBadge, dayKey, formatDayHeading, formatLongDate, formatTime, startOfDay } from '@/lib/dates';

/** Mayor Hammoud's neighborhood walks (ingest/src/sources/city-walks.ts). */
export const WALKS = 'mayors-neighborhood-walks';

/**
 * What a city item is, at a glance: its icon tile, colors and label. Read from the source, category and
 * title, the same way the filters do.
 */
type CityType = 'walk' | 'meeting' | 'election' | 'pickup' | 'closure' | 'roads' | 'notice';
const TYPES: Record<CityType, { icon: SFSymbol; colors: [string, string] }> = {
  walk: { icon: 'figure.walk', colors: ['#F7B955', '#E58A1F'] },
  meeting: { icon: 'building.columns.fill', colors: ['#2F8AA3', Brand.teal] },
  election: { icon: 'checkmark.seal.fill', colors: ['#7C6BD6', '#4F3FA8'] },
  pickup: { icon: 'leaf.fill', colors: ['#7FBF6A', '#3E8E4E'] },
  closure: { icon: 'xmark.octagon.fill', colors: ['#F07A6A', '#C9453A'] },
  roads: { icon: 'wrench.and.screwdriver.fill', colors: ['#8EA4AE', '#4F6670'] },
  notice: { icon: 'megaphone.fill', colors: ['#5FB3C9', '#2F8AA3'] },
};

export function cityTypeOf(e: EventItem): CityType {
  if (e.source?.slug === WALKS) return 'walk';
  if (e.category?.slug === 'elections') return 'election';
  if (e.category?.slug === 'government') return 'meeting';
  const title = e.title.toLowerCase();
  if (/\b(closed|closure|closing|cancel)/.test(title)) return 'closure';
  if (/leaf|trash|recycl|yard waste|bulk|pick ?up|collection|compost|brush/.test(title)) return 'pickup';
  if (/water|hydrant|street|road|sewer|snow|construction|paving|lane/.test(title)) return 'roads';
  return 'notice';
}

type Section = { key: string; date: Date; title: string; subtitle: string; data: EventItem[] };

/** By Detroit day; anything already running counts as today. */
function groupByDay(events: EventItem[]): Section[] {
  const today = startOfDay();
  const sections = new Map<string, Section>();
  for (const e of events) {
    const at = new Date(e.starts_at) < today ? today : new Date(e.starts_at);
    const key = dayKey(at);
    if (!sections.has(key)) {
      const title = formatDayHeading(at);
      sections.set(key, { key, date: at, title, subtitle: title === formatLongDate(at) ? '' : formatLongDate(at), data: [] });
    }
    sections.get(key)!.data.push(e);
  }
  return [...sections.values()];
}

/** The city's day, in the Discover style: a calendar badge per day and a card per item. */
export function CityList({
  events,
  loading,
  refreshing,
  onRefresh,
  error,
  header,
  empty,
}: {
  events: EventItem[] | undefined;
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  error: Error | null;
  header?: ReactElement;
  empty?: ReactElement;
}) {
  const theme = useTheme();
  return (
    <SectionList
      sections={groupByDay(events ?? [])}
      keyExtractor={(e) => e.id}
      renderItem={({ item }) => <CityCard event={item} />}
      renderSectionHeader={({ section }) => {
        const badge = dateBadge(section.date);
        return (
          <View style={[styles.dayHeader, { backgroundColor: theme.background }]}>
            <View style={[styles.dayBadge, { backgroundColor: theme.surface }, CardShadow]}>
              <ThemedText style={[styles.dayMonth, { color: theme.tint }]}>{badge.month}</ThemedText>
              <ThemedText style={styles.dayNum}>{badge.day}</ThemedText>
            </View>
            <View style={{ flex: 1 }}>
              <ThemedText style={styles.dayTitle}>{section.title}</ThemedText>
              {section.subtitle ? (
                <ThemedText style={styles.daySub} themeColor="textSecondary">
                  {section.subtitle}
                </ThemedText>
              ) : null}
            </View>
            <View style={[styles.countPill, { backgroundColor: theme.tintSoft }]}>
              <ThemedText style={[styles.countText, { color: theme.tint }]}>{t('city.count', { count: section.data.length })}</ThemedText>
            </View>
          </View>
        );
      }}
      ItemSeparatorComponent={() => <View style={{ height: Spacing.two + 2 }} />}
      ListHeaderComponent={header}
      ListEmptyComponent={
        <View style={styles.empty}>
          {loading ? (
            <ActivityIndicator />
          ) : error ? (
            <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
              {`${t('common.loadEventsError')}\n${error.message}`}
            </ThemedText>
          ) : (
            empty
          )}
        </View>
      }
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
      stickySectionHeadersEnabled
    />
  );
}

export function CityCard({ event }: { event: EventItem }) {
  const theme = useTheme();
  const type = cityTypeOf(event);
  const look = TYPES[type];
  const when = event.all_day ? event.hours_text ?? t('dates.allDay') : event.ends_at ? `${formatTime(event.starts_at)} – ${formatTime(event.ends_at)}` : formatTime(event.starts_at);
  const place = event.venue?.name ?? event.location_text?.split(',')[0] ?? null;
  return (
    <Pressable
      onPress={() => router.push(`/event/${event.id}`)}
      style={({ pressed }) => [styles.card, CardShadow, { backgroundColor: theme.surface, opacity: pressed ? 0.85 : 1 }]}>
      <LinearGradient colors={look.colors} style={styles.tile}>
        <SymbolView name={look.icon} tintColor="#fff" size={22} />
      </LinearGradient>
      <View style={styles.body}>
        <View style={styles.topRow}>
          <View style={[styles.typePill, { backgroundColor: `${look.colors[1]}1F` }]}>
            <ThemedText style={[styles.typeText, { color: look.colors[1] }]}>{t(`city.types.${type}` as TKey)}</ThemedText>
          </View>
          {event.status === 'cancelled' ? (
            <View style={[styles.typePill, { backgroundColor: theme.alertHigh }]}>
              <ThemedText style={[styles.typeText, { color: theme.danger }]}>{t('event.cancelled')}</ThemedText>
            </View>
          ) : null}
        </View>
        <ThemedText style={styles.title} numberOfLines={3}>
          {eventText(event).title}
        </ThemedText>
        <View style={styles.metaRow}>
          <SymbolView name="clock" tintColor={theme.tint} size={13} />
          <ThemedText style={[styles.meta, { color: theme.tint }]}>{when}</ThemedText>
        </View>
        {place ? (
          <View style={styles.metaRow}>
            <SymbolView name="mappin" tintColor={theme.textTertiary} size={13} />
            <ThemedText style={styles.meta} themeColor="textSecondary" numberOfLines={1}>
              {place}
            </ThemedText>
          </View>
        ) : null}
      </View>
      <SymbolView name="chevron.forward" tintColor={theme.textTertiary} size={13} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: Spacing.three + 4, paddingBottom: Spacing.six },
  dayHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingTop: Spacing.four, paddingBottom: Spacing.three },
  dayBadge: { width: 50, borderRadius: Radius.md, paddingVertical: 5, alignItems: 'center' },
  dayMonth: { fontSize: 11, lineHeight: 14, fontWeight: 800, letterSpacing: 0.6 },
  dayNum: { fontSize: 20, lineHeight: 23, fontWeight: 800 },
  dayTitle: { fontSize: 20, lineHeight: 25, fontWeight: 800, letterSpacing: -0.3 },
  daySub: { fontSize: 13, lineHeight: 17, fontWeight: 500 },
  countPill: { borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  countText: { fontSize: 12, lineHeight: 15, fontWeight: 800 },
  card: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.xl, padding: Spacing.three },
  tile: { width: 52, height: 52, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 4 },
  topRow: { flexDirection: 'row', gap: Spacing.two },
  typePill: { borderRadius: Radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  typeText: { fontSize: 11, lineHeight: 14, fontWeight: 800, letterSpacing: 0.4, textTransform: 'uppercase' },
  title: { fontSize: 16, lineHeight: 21, fontWeight: 700, letterSpacing: -0.2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  meta: { flexShrink: 1, fontSize: 13, lineHeight: 17, fontWeight: 600 },
  empty: { paddingVertical: Spacing.six, alignItems: 'center' },
});
