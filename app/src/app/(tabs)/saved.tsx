import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chip } from '@/components/chip';
import { EmptyState } from '@/components/empty-state';
import { EventList } from '@/components/event-list';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { hScrollStyles, t } from '@/i18n';
import { getSavedEvents } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useSaved } from '@/lib/saved';

export default function SavedScreen() {
  const theme = useTheme();
  const { user } = useAuth();
  const { version } = useSaved();
  const [filter, setFilter] = useState<'all' | 'going' | 'interested'>('all');

  const saved = useAsync(async () => {
    if (!user) return [];
    const now = Date.now();
    // Hide events that are over.
    return (await getSavedEvents()).filter((e) => new Date(e.ends_at ?? e.starts_at).getTime() > now - 3_600_000);
  }, [user?.id ?? null, version]);

  const all = saved.data ?? [];
  const goingCount = all.filter((e) => e.rsvp === 'going').length;
  const shown = filter === 'all' ? all : all.filter((e) => e.rsvp === filter);

  const header = (
    <View style={styles.header}>
      <ThemedText style={styles.title}>{t('myEvents.title')}</ThemedText>
      {all.length ? (
        <ScrollView horizontal style={hScrollStyles().scroller} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label={t('myEvents.all', { count: all.length })} selected={filter === 'all'} onPress={() => setFilter('all')} />
          <Chip label={t('myEvents.going', { count: goingCount })} selected={filter === 'going'} onPress={() => setFilter('going')} />
          <Chip label={t('myEvents.interested', { count: all.length - goingCount })} selected={filter === 'interested'} onPress={() => setFilter('interested')} />
        </ScrollView>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.background }]}>
      <EventList
        events={user ? shown : []}
        loading={!!user && saved.loading}
        refreshing={saved.refreshing}
        onRefresh={saved.refresh}
        error={saved.error}
        header={header}
        empty={
          user ? (
            <EmptyState
              icon="heart"
              title={filter === 'going' ? t('myEvents.noPlansTitle') : t('myEvents.noSavedTitle')}
              message={filter === 'going' ? t('myEvents.noPlansMsg') : t('myEvents.noSavedMsg')}
              actionLabel={t('myEvents.findSomething')}
              onAction={() => router.navigate('/explore')}
            />
          ) : (
            <EmptyState
              icon="heart.fill"
              title={t('myEvents.signedOutTitle')}
              message={t('myEvents.signedOutMsg')}
              actionLabel={t('myEvents.signIn')}
              onAction={() => router.push('/sign-in')}
            />
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingTop: Spacing.two, gap: Spacing.three },
  chips: { gap: Spacing.two },
  title: { fontSize: 34, lineHeight: 40, fontWeight: 800, letterSpacing: -0.8 },
});
