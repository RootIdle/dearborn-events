import { useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chip } from '@/components/chip';
import { EmptyState } from '@/components/empty-state';
import { EventList } from '@/components/event-list';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { categoryName, getLang, hScrollStyles, t } from '@/i18n';
import { getCategories, getEvents } from '@/lib/api';
import { startOfDay, weekendRange } from '@/lib/dates';

const RANGES = {
  today: { get: () => ({ from: new Date(), to: startOfDay(new Date(), 1) }) },
  tomorrow: { get: () => ({ from: startOfDay(new Date(), 1), to: startOfDay(new Date(), 2) }) },
  weekend: { get: () => weekendRange() },
  week: { get: () => ({ from: new Date(), to: startOfDay(new Date(), 7) }) },
  month: { get: () => ({ from: new Date(), to: startOfDay(new Date(), 30) }) },
} as const;
type RangeKey = keyof typeof RANGES;

const HOLIDAYS = -1;
// City business has its own tab.
const CIVIC = ['government', 'city-services', 'elections', 'food-help'];

export default function ExploreScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ range?: RangeKey; focus?: string }>();
  const [range, setRange] = useState<RangeKey>(params.range && params.range in RANGES ? params.range : 'week');
  const [seenRangeParam, setSeenRangeParam] = useState(params.range);
  // A category id, HOLIDAYS, or null for everything.
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  // Deep links from Discover ("See all"): adopt a new range param when it changes.
  if (params.range !== seenRangeParam) {
    setSeenRangeParam(params.range);
    if (params.range && params.range in RANGES) setRange(params.range);
  }

  // Search pill on Discover focuses the field.
  useEffect(() => {
    if (params.focus) inputRef.current?.focus();
  }, [params.focus]);

  // Debounce typing so we don't query on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => setSearch(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  const categories = useAsync(getCategories, []);
  // A search looks across the next 90 days regardless of the date chip.
  const events = useAsync(
    () =>
      getEvents({
        ...(search ? { from: new Date(), to: startOfDay(new Date(), 90) } : RANGES[range].get()),
        categoryIds: categoryId && categoryId > 0 ? [categoryId] : undefined,
        // Browsing shows events and holidays; city notices live in the City tab. A search finds everything.
        kinds: search ? undefined : categoryId === HOLIDAYS ? ['observance'] : ['event', 'observance'],
        search,
      }),
    [range, categoryId, search],
  );

  const header = (
    <View style={styles.header}>
      <ThemedText style={styles.title}>{t('explore.title')}</ThemedText>
      <View style={[styles.search, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <SymbolView name="magnifyingglass" tintColor={theme.textSecondary} size={17} />
        <TextInput
          ref={inputRef}
          value={query}
          onChangeText={setQuery}
          placeholder={t('discover.searchPlaceholder')}
          placeholderTextColor={theme.textTertiary}
          returnKeyType="search"
          autoCorrect={false}
          style={[styles.input, { color: theme.text, textAlign: getLang() === 'ar' ? 'right' : 'left' }]}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={10}>
            <SymbolView name="xmark.circle.fill" tintColor={theme.textTertiary} size={17} />
          </Pressable>
        ) : null}
      </View>
      {!search ? (
        <ScrollView horizontal style={hScrollStyles().scroller} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {(Object.keys(RANGES) as RangeKey[]).map((k) => (
            <Chip key={k} label={t(`explore.ranges.${k}`)} selected={range === k} onPress={() => setRange(k)} />
          ))}
        </ScrollView>
      ) : null}
      <ScrollView horizontal style={hScrollStyles().scroller} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip label={t('explore.allCategories')} selected={categoryId === null} onPress={() => setCategoryId(null)} />
        <Chip label={t('explore.holidays')} selected={categoryId === HOLIDAYS} onPress={() => setCategoryId(HOLIDAYS)} />
        {categories.data?.filter((c) => !CIVIC.includes(c.slug)).map((c) => (
          <Chip key={c.id} label={categoryName(c)} selected={categoryId === c.id} onPress={() => setCategoryId(c.id)} />
        ))}
      </ScrollView>
      {events.data?.length ? (
        <ThemedText style={styles.count} themeColor="textSecondary">
          {t('explore.count', { count: events.data.length })}
        </ThemedText>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.background }]}>
      <EventList
        events={events.data}
        loading={events.loading}
        refreshing={events.refreshing}
        onRefresh={events.refresh}
        error={events.error}
        header={header}
        empty={
          <EmptyState
            icon="calendar.badge.exclamationmark"
            title={t('explore.emptyTitle')}
            message={search ? t('explore.emptySearch', { q: search }) : t('explore.emptyFilters')}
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
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 2,
    borderRadius: Radius.pill,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 13 },
  chips: { gap: Spacing.two },
  count: { fontSize: 13, fontWeight: 600, marginBottom: -Spacing.two },
});
