import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { alertTitle, alertWhen, type Alert } from '@/lib/api';

export function AlertBanner({ alert, moreCount }: { alert: Alert; moreCount: number }) {
  const theme = useTheme();
  const severe = alert.priority === 'high' || alert.priority === 'urgent';

  return (
    <Pressable onPress={() => router.push('/alerts')}
        style={({ pressed }) => [
          styles.banner,
          { backgroundColor: severe ? theme.alertHigh : theme.alertNormal, opacity: pressed ? 0.8 : 1 },
        ]}>
        <SymbolView
          name={severe ? 'exclamationmark.triangle.fill' : 'megaphone.fill'}
          tintColor={severe ? theme.danger : theme.text}
          size={18}
        />
        <View style={styles.text}>
          <ThemedText style={styles.title} numberOfLines={2}>
            {alertTitle(alert)}
          </ThemedText>
          <ThemedText style={styles.sub} themeColor="textSecondary">
            {[alertWhen(alert), t('alerts.cityNotice')].filter(Boolean).join(' · ')}
            {moreCount > 0 ? ` · ${t('alerts.more', { count: moreCount })}` : ''}
          </ThemedText>
        </View>
        <SymbolView name="chevron.forward" tintColor={theme.textSecondary} size={13} />
      </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.lg, paddingVertical: 12, paddingHorizontal: Spacing.three },
  text: { flex: 1 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: 700 },
  sub: { fontSize: 13, lineHeight: 17, fontWeight: 500 },
});
