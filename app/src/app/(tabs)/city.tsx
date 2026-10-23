import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AlertBanner } from '@/components/alert-banner';
import { Chip } from '@/components/chip';
import { EmptyState } from '@/components/empty-state';
import { EventList } from '@/components/event-list';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { hScrollStyles, t, type TKey } from '@/i18n';
import { getActiveAlerts, getEvents, type EventItem } from '@/lib/api';
import { startOfDay } from '@/lib/dates';

const CITY = 'dearborn-city-calendar';

/** Filters over the city calendar. Meetings and elections by category; notices and holidays by kind. */
const FILTERS: Record<string, (e: EventItem) => boolean> = {
  all: () => true,
  meetings: (e) => e.category?.slug === 'government',
  notices: (e) => e.kind === 'notice' && !['government', 'elections'].includes(e.category?.slug ?? ''),
  elections: (e) => e.category?.slug === 'elections',
  holidays: (e) => e.kind === 'observance',
};
type FilterKey = keyof typeof FILTERS;

/**
 * City business from the city's public calendar: meetings, elections, closures, trash and leaf pickup,
 * deadlines and holidays. Fun events the city hosts (Festival of Trees, Dearborn Specials, concerts) are
 * 'event' kind and live in Discover, not here.
 */
export default function CityScreen() {
  const theme = useTheme();
  const [filter, setFilter] = useState<FilterKey>('all');
  const { data, loading, refreshing, refresh, error } = useAsync(async () => {
    const now = new Date();
    const [events, alerts] = await Promise.all([
      getEvents({ from: now, to: startOfDay(now, 45), sourceSlug: CITY, kinds: ['notice', 'observance'], limit: 400 }),
      getActiveAlerts().catch(() => []),
    ]);
    return { events, alerts };
  }, []);

  const events = data?.events.filter(FILTERS[filter]);

  const header = (
    <View style={styles.header}>
      <ThemedText style={styles.title}>{t('city.title')}</ThemedText>
      <ThemedText style={styles.sub} themeColor="textSecondary">
        {t('city.sub')}
      </ThemedText>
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
      <EventList
        events={events}
        loading={loading}
        refreshing={refreshing}
        onRefresh={refresh}
        error={error}
        header={header}
        empty={<EmptyState icon="building.columns" title={t('city.emptyTitle')} message={t('city.emptyMsg')} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { gap: Spacing.three, paddingTop: Spacing.two },
  title: { fontSize: 34, lineHeight: 40, fontWeight: 800, letterSpacing: -0.8 },
  sub: { fontSize: 14, lineHeight: 20 },
  chips: { gap: Spacing.two },
});
