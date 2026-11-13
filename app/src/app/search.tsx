/** Search events, venues and organizers (Home's search bar). Upcoming events, soonest first. */
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { EventRow } from '@/components/event-card';
import { Text } from '@/components/themed-text';
import { Skeleton, StateMessage } from '@/components/ui';
import { fontFamilyFor } from '@/constants/fonts';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t, useI18n } from '@/i18n';
import { getEvents } from '@/lib/api';
import { useTheme } from '@/lib/theme';

export default function SearchScreen() {
  const p = useTheme();
  const { isRTL } = useI18n();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(id);
  }, [q]);
  const { data, loading, error, refresh } = useAsync(async () => {
    if (debounced.length < 2) return [];
    const now = new Date();
    return getEvents({ from: now, to: new Date(now.getTime() + 300 * 86_400_000), search: debounced, limit: 40 });
  }, [debounced]);

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={[styles.field, { backgroundColor: p.card, borderColor: p.line }]}>
        <SymbolView name="magnifyingglass" tintColor={p.muted} size={17} />
        <TextInput
          keyboardAppearance={p.dark ? 'dark' : 'light'}
          value={q}
          onChangeText={setQ}
          autoFocus
          placeholder={t('search.placeholder')}
          placeholderTextColor={p.muted}
          accessibilityLabel={t('search.title')}
          returnKeyType="search"
          clearButtonMode="while-editing"
          style={{ flex: 1, color: p.text, fontSize: 16, fontFamily: fontFamilyFor(400, isRTL), textAlign: isRTL ? 'right' : 'left', minHeight: 48 }}
        />
      </View>
      <ScrollView contentContainerStyle={{ padding: Spacing.gutter, gap: 10 }} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
        {debounced.length < 2 ? (
          <Text variant="small" color="muted" style={{ textAlign: 'center', marginTop: 24 }}>
            {t('search.hint')}
          </Text>
        ) : loading ? (
          [0, 1, 2].map((i) => <Skeleton key={i} height={84} radius={Radius.card} />)
        ) : error ? (
          <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={refresh} icon="wifi.exclamationmark" />
        ) : data?.length ? (
          data.map((e) => <EventRow key={e.id} event={e} />)
        ) : (
          <StateMessage title={t('search.empty', { q: debounced })} icon="magnifyingglass" />
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { margin: Spacing.gutter, marginBottom: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1 },
});
