/**
 * City: everything on the City of Dearborn's own calendar (dearborn.gov/complete-city-dearborn-calendar, imported
 * from its public feed 3 times a day for the calendar's full length), plus the Mayor's neighborhood walks and the
 * City's yearly events. Only the City; no venues, no other organizers. Grouped by month, past items left out.
 */
import { router, useFocusEffect } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/themed-text';
import { Chip, Skeleton, StateMessage } from '@/components/ui';
import { Radius, Spacing, Swatch, TAB_BAR_SPACE } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { hScrollStyles, t, useI18n, type TKey } from '@/i18n';
import { eventText, getEvents, type EventItem } from '@/lib/api';
import { asOfNextDate, dateBadge, dayKey, formatMonth, formatShortDate, startOfDay, timeRange } from '@/lib/dates';
import { useTheme } from '@/lib/theme';

const CITY_SOURCES = ['dearborn-city-calendar', 'mayors-neighborhood-walks', 'city-recurring'];
const WALKS = 'mayors-neighborhood-walks';

type CityType = 'event' | 'walk' | 'meeting' | 'election' | 'pickup' | 'closure' | 'roads' | 'holiday' | 'notice';
const TYPES: Record<CityType, { icon: SFSymbol; color: string }> = {
  event: { icon: 'sparkles', color: Swatch.yellow },
  walk: { icon: 'figure.walk', color: Swatch.orange },
  meeting: { icon: 'building.columns.fill', color: Swatch.sky },
  election: { icon: 'checkmark.seal.fill', color: Swatch.violet },
  pickup: { icon: 'leaf.fill', color: Swatch.green },
  closure: { icon: 'xmark.octagon.fill', color: Swatch.pink },
  roads: { icon: 'wrench.and.screwdriver.fill', color: Swatch.teal },
  holiday: { icon: 'star.fill', color: Swatch.peach },
  notice: { icon: 'megaphone.fill', color: Swatch.blue },
};

function typeOf(e: EventItem): CityType {
  if (e.source?.slug === WALKS) return 'walk';
  if (e.kind === 'event') return 'event';
  if (e.kind === 'observance') return 'holiday';
  if (e.category?.slug === 'elections') return 'election';
  if (e.category?.slug === 'government') return 'meeting';
  const title = e.title.toLowerCase();
  if (/\b(closed|closure|closing|cancel)/.test(title)) return 'closure';
  if (/leaf|trash|recycl|yard waste|bulk|pick ?up|collection|compost|brush/.test(title)) return 'pickup';
  if (/water|hydrant|street|road|sewer|snow|construction|paving|lane/.test(title)) return 'roads';
  return 'notice';
}

function typeLabel(type: CityType): string {
  if (type === 'event') return t('city.typeEvent');
  if (type === 'holiday') return t('city.typeHoliday');
  return t(`city.types.${type}` as TKey);
}

const FILTERS: Record<string, (e: EventItem) => boolean> = {
  all: () => true,
  events: (e) => typeOf(e) === 'event',
  meetings: (e) => typeOf(e) === 'meeting',
  notices: (e) => ['notice', 'pickup', 'closure', 'roads', 'holiday'].includes(typeOf(e)),
  elections: (e) => typeOf(e) === 'election',
  walks: (e) => typeOf(e) === 'walk',
};
type FilterKey = keyof typeof FILTERS;

export default function CityTab() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { lang } = useI18n();
  const [filter, setFilter] = useState<FilterKey>('all');
  const { data, loading, refreshing, refresh, error, reload } = useAsync(async () => {
    const now = new Date();
    return { list: await getEvents({ from: startOfDay(now), to: startOfDay(now, 420), sources: CITY_SOURCES, limit: 1500 }) };
  }, [lang]);
  // The clock the list is checked against: every minute, and whenever you come back, so a meeting that just ended
  // leaves the list on its own (the list itself reloads too).
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setClock(Date.now()), 60_000);
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        setClock(Date.now());
        reload();
      }
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [reload]);
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      setClock(Date.now());
      if (first.current) {
        first.current = false;
        return;
      }
      reload();
    }, [reload]),
  );

  const sections = useMemo(() => {
    const now = clock;
    // Nothing that has already ended (an all-day notice stays through its day); a series shows its next date.
    const upcoming = (data?.list ?? []).filter((e) => {
      if (e.date_status === 'tba') return false;
      const n = asOfNextDate(e);
      return new Date(n.ends_at ?? n.starts_at).getTime() > now || (n.all_day && dayKey(n.starts_at) === dayKey(new Date(now)));
    });
    const items = upcoming.filter(FILTERS[filter]);
    const byMonth = new Map<string, EventItem[]>();
    for (const e of items) {
      const m = formatMonth(rowDay(e, now));
      byMonth.set(m, [...(byMonth.get(m) ?? []), e]);
    }
    return [...byMonth].map(([title, items]) => ({ title, data: items }));
  }, [data, filter, clock]);

  const now = clock;
  // Exactly the rows listed under today's date below (same filter, same date the row shows).
  const today = sections.flatMap((s) => s.data).filter((e) => dayKey(rowDay(e, now)) === dayKey(new Date(now)));

  const header = (
    <View style={{ gap: 14, paddingTop: insets.top + Spacing.two }}>
      <View style={{ paddingHorizontal: Spacing.gutter, gap: 4 }}>
        <Text variant="display" accessibilityRole="header">
          {t('city.title')}
        </Text>
        <Text variant="body" color="muted">
          {t('city.tagline')}
        </Text>
      </View>
      {data ? (
        <View style={[styles.today, { backgroundColor: p.card, borderColor: p.line, borderWidth: 1, marginHorizontal: Spacing.gutter }]}>
          <View style={[styles.todayIcon, { backgroundColor: p.accent }]}>
            <SymbolView name="building.columns.fill" tintColor={p.onAccent} size={20} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="eyebrow" color="accentText">
              {t('city.todayKicker').toLocaleUpperCase()}
            </Text>
            <Text variant="headline">
              {today.length ? t('city.todayCount', { count: today.length }) : t('city.todayQuiet')}
            </Text>
          </View>
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={hScrollStyles().scroller} contentContainerStyle={{ gap: 8, paddingHorizontal: Spacing.gutter }} accessibilityRole="tablist">
        {(Object.keys(FILTERS) as FilterKey[]).map((k) => (
          <View key={k} style={hScrollStyles().item}>
            <Chip tab label={k === 'events' ? t('city.events') : t(`city.filters.${k}` as TKey)} selected={filter === k} onPress={() => setFilter(k)} />
          </View>
        ))}
      </ScrollView>
    </View>
  );

  return (
    <SectionList
      style={{ flex: 1, backgroundColor: p.bg }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_SPACE }}
      sections={sections}
      keyExtractor={(e) => e.id}
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={header}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.muted} />}
      renderSectionHeader={({ section }) => (
        <Text variant="section" style={{ paddingHorizontal: Spacing.gutter, marginTop: 22, marginBottom: 10 }}>
          {section.title}
        </Text>
      )}
      renderItem={({ item }) => <CityRow event={item} now={now} />}
      ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
      ListEmptyComponent={
        loading ? (
          <View style={{ padding: Spacing.gutter, gap: 8 }}>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} height={68} radius={Radius.card} />
            ))}
          </View>
        ) : error ? (
          <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={refresh} icon="wifi.exclamationmark" />
        ) : (
          <StateMessage title={filter === 'walks' ? t('city.walksEmptyTitle') : t('city.emptyTitle')} body={filter === 'walks' ? t('city.walksEmptyMsg') : t('city.emptyMsg')} icon="building.columns" />
        )
      }
    />
  );
}

/** The day a row is listed under: its start, or today for something that started earlier and is still on. */
function rowDay(e: EventItem, now: number): Date {
  return new Date(Math.max(Date.parse(e.starts_at), startOfDay(new Date(now)).getTime()));
}

function CityRow({ event, now }: { event: EventItem; now: number }) {
  const p = useTheme();
  const type = TYPES[typeOf(event)];
  const at = rowDay(event, now);
  const b = dateBadge(at);
  const time = event.all_day ? t('dates.allDay') : timeRange(event.starts_at, event.ends_at);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/event/[id]', params: { id: event.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${eventText(event).title}. ${formatShortDate(at)}, ${time}`}
      style={({ pressed }) => [styles.row, { backgroundColor: p.card, borderColor: p.line, opacity: pressed ? 0.85 : 1 }]}>
      <View style={styles.date}>
        <Text variant="eyebrow" color="muted" style={{ fontSize: 11 }} maxFontSizeMultiplier={1.3}>
          {b.month}
        </Text>
        <Text variant="headline" maxFontSizeMultiplier={1.3}>
          {b.day}
        </Text>
      </View>
      <View style={[styles.icon, { backgroundColor: type.color }]}>
        <SymbolView name={type.icon} tintColor={p.ink} size={16} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="smallStrong" numberOfLines={2}>
          {eventText(event).title}
        </Text>
        <Text variant="caption" color="muted" numberOfLines={1}>
          {[time, typeLabel(typeOf(event))].join(' · ')}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  today: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: Radius.xl, padding: 16 },
  todayIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginHorizontal: Spacing.gutter, borderRadius: Radius.card, borderWidth: 1, minHeight: 68 },
  date: { minWidth: 36, alignItems: 'center' },
  icon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
