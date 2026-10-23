import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar-stack';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { getAttendees, getEvent } from '@/lib/api';

export default function AttendeesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const { data, loading } = useAsync(async () => {
    const [event, people] = await Promise.all([getEvent(id), getAttendees(id, 100)]);
    return { going: event?.going ?? people.length, people };
  }, [id]);

  const hidden = data ? data.going - data.people.length : 0;

  return (
    <FlatList
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      data={data?.people ?? []}
      keyExtractor={(p, i) => `${p.name}-${i}`}
      ListHeaderComponent={
        data ? (
          <ThemedText style={styles.header} themeColor="textSecondary">
            {t('event.goingHeadline', { count: data.going })}
          </ThemedText>
        ) : undefined
      }
      renderItem={({ item }) => (
        <View style={styles.row}>
          <Avatar person={item} size={44} />
          <ThemedText style={styles.name}>{item.is_me ? `${item.name} ${t('attendees.you')}` : item.name}</ThemedText>
        </View>
      )}
      ItemSeparatorComponent={() => <View style={[styles.sep, { backgroundColor: theme.border }]} />}
      ListEmptyComponent={loading ? <ActivityIndicator style={{ marginTop: Spacing.five }} /> : undefined}
      ListFooterComponent={
        hidden > 0 ? (
          <ThemedText style={styles.footer} themeColor="textTertiary">
            {t('attendees.hidden', { count: hidden })}
          </ThemedText>
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, paddingBottom: Spacing.six },
  header: { fontSize: 14, fontWeight: 600, marginBottom: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two + 2 },
  name: { fontSize: 17, fontWeight: 600 },
  sep: { height: StyleSheet.hairlineWidth, marginStart: 44 + Spacing.three },
  footer: { fontSize: 14, marginTop: Spacing.three, textAlign: 'center' },
});
