import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { alertTitle, alertWhen, getActiveAlerts, type Alert } from '@/lib/api';
import { formatDayHeading } from '@/lib/dates';

export default function AlertsScreen() {
  const theme = useTheme();
  const { data, error, loading, refreshing, refresh } = useAsync(getActiveAlerts, []);

  return (
    <FlatList
      style={{ backgroundColor: theme.background }}
      data={data ?? []}
      keyExtractor={(a) => a.id}
      renderItem={({ item }) => <AlertRow alert={item} />}
      ItemSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
      ListEmptyComponent={
        loading ? (
          <ActivityIndicator style={{ marginTop: Spacing.five }} />
        ) : (
          <EmptyState
            icon="checkmark.seal"
            title={error ? t('alerts.loadError') : t('alerts.allClear')}
            message={error ? error.message : t('alerts.allClearMsg')}
          />
        )
      }
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
    />
  );
}

function AlertRow({ alert }: { alert: Alert }) {
  const theme = useTheme();
  const severe = alert.priority === 'high' || alert.priority === 'urgent';
  return (
    <Pressable
      disabled={!alert.event_id}
      onPress={() => alert.event_id && router.push({ pathname: '/event/[id]', params: { id: alert.event_id } })}
      style={({ pressed }) => [styles.row, { backgroundColor: severe ? theme.alertHigh : theme.surface, opacity: pressed ? 0.8 : 1 }]}>
      <View style={[styles.icon, { backgroundColor: severe ? 'transparent' : theme.tintSoft }]}>
        <SymbolView
          name={severe ? 'exclamationmark.triangle.fill' : alert.priority === 'low' ? 'speaker.wave.2.fill' : 'megaphone.fill'}
          tintColor={severe ? theme.danger : theme.tint}
          size={19}
        />
      </View>
      <View style={styles.text}>
        <ThemedText style={styles.title}>{alertTitle(alert)}</ThemedText>
        <ThemedText style={styles.meta} themeColor="textSecondary">
          {alertWhen(alert) ?? t('alerts.until', { day: formatDayHeading(new Date(new Date(alert.expires_at).getTime() - 1)) })}
        </ThemedText>
        {alert.body ? (
          <ThemedText style={styles.meta} themeColor="textSecondary" numberOfLines={3}>
            {alert.body}
          </ThemedText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, paddingBottom: Spacing.six },
  row: { flexDirection: 'row', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.lg },
  icon: { width: 40, height: 40, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 16, lineHeight: 21, fontWeight: 700 },
  meta: { fontSize: 14, lineHeight: 19 },
});
