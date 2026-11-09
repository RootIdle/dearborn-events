import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SmoothHeight } from '@/components/smooth-height';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { alertTitle, alertWhen, type Alert } from '@/lib/api';

function Row({ alert }: { alert: Alert }) {
  const theme = useTheme();
  const severe = alert.priority === 'high' || alert.priority === 'urgent';
  return (
    <Pressable
      onPress={() => router.push('/alerts')}
      style={({ pressed }) => [styles.row, { backgroundColor: severe ? theme.alertHigh : theme.alertNormal, opacity: pressed ? 0.8 : 1 }]}>
      <SymbolView name={severe ? 'exclamationmark.triangle.fill' : 'megaphone.fill'} tintColor={severe ? theme.danger : theme.text} size={18} />
      <View style={styles.text}>
        <ThemedText style={styles.title} numberOfLines={2}>
          {alertTitle(alert)}
        </ThemedText>
        <ThemedText style={styles.sub} themeColor="textSecondary">
          {[alertWhen(alert), t('alerts.cityNotice')].filter(Boolean).join(' · ')}
        </ThemedText>
      </View>
      <SymbolView name="chevron.forward" tintColor={theme.textSecondary} size={13} />
    </Pressable>
  );
}

/** The most important city notice, with any others folded underneath it. */
export function AlertBanner({ alerts }: { alerts: Alert[] }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const rest = alerts.slice(1);
  return (
    <View style={styles.stack}>
      <Row alert={alerts[0]} />
      {rest.length ? (
        <>
          <SmoothHeight>
            {open ? (
              <View style={styles.stack}>
                {rest.map((a) => (
                  <Row key={a.id} alert={a} />
                ))}
              </View>
            ) : null}
          </SmoothHeight>
          <Pressable
            onPress={() => setOpen((v) => !v)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            style={({ pressed }) => [styles.more, { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.7 : 1 }]}>
            <ThemedText style={styles.moreText}>{open ? t('alerts.showLess') : t('alerts.showMore', { count: rest.length })}</ThemedText>
            <SymbolView name={open ? 'chevron.up' : 'chevron.down'} tintColor={theme.text} size={11} />
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.lg, paddingVertical: 12, paddingHorizontal: Spacing.three },
  text: { flex: 1 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: 700 },
  sub: { fontSize: 13, lineHeight: 17, fontWeight: 500 },
  more: { flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: 6, borderRadius: Radius.pill, paddingHorizontal: 14, paddingVertical: 7 },
  moreText: { fontSize: 13, lineHeight: 17, fontWeight: 700 },
});
