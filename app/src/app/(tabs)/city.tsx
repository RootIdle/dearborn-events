import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AlertBanner } from '@/components/alert-banner';
import { Chip } from '@/components/chip';
import { CityList, WALKS } from '@/components/city-list';
import { EmptyState } from '@/components/empty-state';
import { ThemedText } from '@/components/themed-text';
import { Brand, Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { hScrollStyles, t, type TKey } from '@/i18n';
import { eventText, getActiveAlerts, getEvents, type EventItem } from '@/lib/api';
import { dayKey, formatTime, startOfDay } from '@/lib/dates';

/** Filters over city business. Meetings and elections by category; the Mayor's walks by source. */
const FILTERS: Record<string, (e: EventItem) => boolean> = {
  all: () => true,
  meetings: (e) => e.category?.slug === 'government',
  walks: (e) => e.source?.slug === WALKS,
  notices: (e) => e.kind === 'notice' && e.source?.slug !== WALKS && !['government', 'elections'].includes(e.category?.slug ?? ''),
  elections: (e) => e.category?.slug === 'elections',
};
type FilterKey = keyof typeof FILTERS;

/**
 * City business: meetings, elections, closures, trash and leaf pickup and deadlines from the city's public
 * calendar, plus the Mayor's neighborhood walks. Holidays and fun events the city hosts (Festival of Trees,
 * Wanderlights, concerts) live in Discover and Explore; a holiday's closure notice stays here.
 */
export default function CityScreen() {
  const theme = useTheme();
  const [filter, setFilter] = useState<FilterKey>('all');
  const { data, loading, refreshing, refresh, error } = useAsync(async () => {
    const now = new Date();
    const [events, alerts] = await Promise.all([
      // Notices come only from the city: its calendar and the Mayor's walks (ingest/src/catalog.ts kindOf).
      getEvents({ from: now, to: startOfDay(now, 45), kinds: ['notice'], limit: 400 }),
      getActiveAlerts().catch(() => []),
    ]);
    // Today's items (anything already running counts), and what's next: the first not yet started.
    const today = events.filter((e) => dayKey(new Date(Math.max(Date.parse(e.starts_at), now.getTime()))) === dayKey(now));
    const next = today.find((e) => !e.all_day && Date.parse(e.starts_at) > now.getTime()) ?? today[0];
    return { events, alerts, today, next };
  }, []);

  const events = data?.events.filter(FILTERS[filter]);
  const today = data?.today ?? [];
  const next = data?.next;

  const header = (
    <View style={styles.header}>
      <ThemedText style={styles.title}>{t('city.title')}</ThemedText>
      <ThemedText style={styles.sub} themeColor="textSecondary">
        {t('city.sub')}
      </ThemedText>

      {/* Today in Dearborn: how much is going on, and what's next. */}
      {data ? (
        <Pressable
          disabled={!next}
          onPress={() => next && router.push(`/event/${next.id}`)}
          style={({ pressed }) => [styles.today, { backgroundColor: theme.tint, opacity: pressed ? 0.9 : 1 }]}>
          <View style={styles.todayIcon}>
            <SymbolView name="building.columns.fill" tintColor={Brand.ink} size={20} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText style={styles.todayKicker}>{t('city.todayKicker')}</ThemedText>
            <ThemedText style={styles.todayTitle}>{today.length ? t('city.todayCount', { count: today.length }) : t('city.todayQuiet')}</ThemedText>
            {next ? (
              <ThemedText style={styles.todayNext} numberOfLines={2}>
                {t('city.todayNext', { title: eventText(next).title, time: next.all_day ? t('dates.allDay') : formatTime(next.starts_at) })}
              </ThemedText>
            ) : null}
          </View>
          {next ? <SymbolView name="chevron.forward" tintColor="rgba(255,255,255,0.8)" size={13} /> : null}
        </Pressable>
      ) : null}

      {data?.alerts[0] ? <AlertBanner alert={data.alerts[0]} moreCount={data.alerts.length - 1} /> : null}
      <ScrollView horizontal style={hScrollStyles().scroller} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {(Object.keys(FILTERS) as FilterKey[]).map((k) => (
          <Chip key={k} label={t(`city.filters.${k}` as TKey)} selected={filter === k} onPress={() => setFilter(k)} />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.background }]}>
      <CityList
        events={events}
        loading={loading}
        refreshing={refreshing}
        onRefresh={refresh}
        error={error}
        header={header}
        empty={
          <EmptyState
            icon={filter === 'walks' ? 'figure.walk' : 'building.columns'}
            title={filter === 'walks' ? t('city.walksEmptyTitle') : t('city.emptyTitle')}
            message={filter === 'walks' ? t('city.walksEmptyMsg') : t('city.emptyMsg')}
          />
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { gap: Spacing.three, paddingTop: Spacing.two },
  title: { fontSize: 34, lineHeight: 40, fontWeight: 800, letterSpacing: -0.8 },
  sub: { fontSize: 14, lineHeight: 20 },
  today: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.xl, padding: Spacing.three },
  todayIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: Brand.amber, alignItems: 'center', justifyContent: 'center' },
  todayKicker: { color: Brand.amber, fontSize: 12, lineHeight: 15, fontWeight: 800, letterSpacing: 0.8, textTransform: 'uppercase' },
  todayTitle: { color: '#fff', fontSize: 19, lineHeight: 24, fontWeight: 800, letterSpacing: -0.3 },
  todayNext: { color: 'rgba(255,255,255,0.85)', fontSize: 14, lineHeight: 19, fontWeight: 500 },
  chips: { gap: Spacing.two },
});
