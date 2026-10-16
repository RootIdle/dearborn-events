import type { ReactElement } from 'react';
import { ActivityIndicator, RefreshControl, SectionList, StyleSheet, View } from 'react-native';

import { EventCardCompact } from '@/components/event-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import type { EventItem } from '@/lib/api';
import { dayKey, formatDayHeading, formatLongDate, startOfDay } from '@/lib/dates';

type Section = { key: string; title: string; subtitle: string; data: EventItem[] };

/** Groups events by Detroit day. Events already running are shown under today. */
function groupByDay(events: EventItem[]): Section[] {
  const today = startOfDay();
  const sections = new Map<string, Section>();
  for (const e of events) {
    const at = new Date(e.starts_at) < today ? today : new Date(e.starts_at);
    const key = dayKey(at);
    if (!sections.has(key)) {
      const title = formatDayHeading(at);
      sections.set(key, { key, title, subtitle: title === formatLongDate(at) ? '' : formatLongDate(at), data: [] });
    }
    sections.get(key)!.data.push(e);
  }
  return [...sections.values()];
}

export function EventList({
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
      renderItem={({ item }) => <EventCardCompact event={item} />}
      renderSectionHeader={({ section }) => (
        <View style={[styles.sectionHeader, { backgroundColor: theme.background }]}>
          <ThemedText style={styles.sectionTitle}>{section.title}</ThemedText>
          {section.subtitle ? (
            <ThemedText style={styles.sectionSub} themeColor="textSecondary">
              {section.subtitle}
            </ThemedText>
          ) : null}
        </View>
      )}
      ItemSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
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
      keyboardDismissMode="on-drag"
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.six },
  sectionHeader: { paddingTop: Spacing.four, paddingBottom: Spacing.two, flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two },
  sectionTitle: { fontSize: 20, lineHeight: 26, fontWeight: 800, letterSpacing: -0.3 },
  sectionSub: { fontSize: 14, fontWeight: 500 },
  empty: { paddingVertical: Spacing.six, alignItems: 'center' },
});
