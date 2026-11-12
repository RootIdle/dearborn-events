/**
 * A season or holiday collection (/collections/{key}): opened from the Home banner, pushes and emails.
 * Upcoming events first, then the ones whose dates aren't set yet.
 */
import { Stack, useLocalSearchParams } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { EventRow } from '@/components/event-card';
import { SeasonArt, bannerColors } from '@/components/season-art';
import { Text } from '@/components/themed-text';
import { Skeleton, StateMessage } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t, useI18n } from '@/i18n';
import { getCollection } from '@/lib/api';
import { tokens } from '@/shared/tokens';
import { useSeason, useTheme } from '@/lib/theme';

const ACCENTS: Record<string, string> = { ...Object.fromEntries(Object.entries(tokens.seasons).map(([k, v]) => [k, v.accent])), ...Object.fromEntries(Object.entries(tokens.holidays).map(([k, v]) => [k, v.accent])) };

export default function CollectionScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const p = useTheme();
  const { theme } = useSeason();
  const { lang, isRTL } = useI18n();
  const { data, loading, error, refreshing, refresh } = useAsync(() => getCollection(key), [key, lang]);
  const title = (() => {
    const v = t(`seasons.${key}.title` as never);
    return v.startsWith('seasons.') ? key : v;
  })();
  const sub = t(`seasons.${key}.sub` as never);
  const accent = ACCENTS[key] ?? theme.accent;
  const c = bannerColors(key, accent);
  const upcoming = (data ?? []).filter((e) => e.date_status !== 'tba');
  const tba = (data ?? []).filter((e) => e.date_status === 'tba');

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: p.bg }}
      contentContainerStyle={{ padding: Spacing.gutter, gap: 12, paddingBottom: Spacing.six }}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.muted} />}>
      <Stack.Screen options={{ title: '' }} />
      <View style={[styles.banner, { backgroundColor: c.bg }]}>
        <SeasonArt art={key} rtl={isRTL} />
        <Text variant="title" style={{ color: c.fg, maxWidth: '52%' }} accessibilityRole="header">
          {title}
        </Text>
        {!sub.startsWith('seasons.') ? (
          <Text variant="small" style={{ color: c.fg, maxWidth: '52%', marginTop: 6 }}>
            {sub}
          </Text>
        ) : null}
      </View>
      {loading && !data ? (
        [0, 1, 2, 3].map((i) => <Skeleton key={i} height={84} radius={Radius.card} />)
      ) : error && !data ? (
        <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={refresh} icon="wifi.exclamationmark" />
      ) : !data?.length ? (
        <StateMessage title={t('collection.empty')} />
      ) : (
        <>
          {upcoming.length ? <Text variant="section" style={{ marginTop: 8 }}>{t('collection.upcoming')}</Text> : null}
          {upcoming.map((e) => (
            <EventRow key={e.id} event={e} />
          ))}
          {tba.length ? <Text variant="section" style={{ marginTop: 8 }}>{t('collection.tba')}</Text> : null}
          {tba.map((e) => (
            <EventRow key={e.id} event={e} />
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  banner: { minHeight: 150, borderRadius: Radius.xl, padding: 22, justifyContent: 'flex-end', overflow: 'hidden', marginBottom: 8 },
});
