import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t, type TKey } from '@/i18n';
import { getNewsletter, setNewsletter, useAuth } from '@/lib/auth';
import {
  disableNotifications,
  enableNotifications,
  getNotifyState,
  pushAvailable,
  updatePrefs,
  type NotifyPrefs,
  type NotifyState,
} from '@/lib/notifications';

const TYPES: { key: keyof NotifyPrefs; icon: SFSymbol }[] = [
  { key: 'updates', icon: 'arrow.triangle.2.circlepath' },
  { key: 'reminders', icon: 'alarm' },
  { key: 'hearts', icon: 'heart' },
  { key: 'new_events', icon: 'sparkles' },
  { key: 'on_sale', icon: 'ticket' },
  { key: 'city_alerts', icon: 'megaphone' },
];

export default function NotificationsScreen() {
  const theme = useTheme();
  const [state, setState] = useState<NotifyState | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    getNotifyState().then(setState);
  }, []);
  const { user } = useAuth();
  const [newsletter, setNewsletterState] = useState<boolean | null>(null);
  useEffect(() => {
    if (user) getNewsletter(user.id).then(setNewsletterState);
  }, [user]);

  if (!state) return null;

  const toggleAll = async (on: boolean) => {
    setNote(null);
    if (!on) {
      await disableNotifications();
      setState({ ...state, enabled: false });
      return;
    }
    const r = await enableNotifications(state.prefs);
    if (r === 'on') setState({ ...state, enabled: true });
    else setNote(t(`notifications.${r}` as TKey));
  };

  const toggleType = async (key: keyof NotifyPrefs, on: boolean) => {
    const prefs = { ...state.prefs, [key]: on };
    setState({ ...state, prefs });
    await updatePrefs(prefs);
  };

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content}>
      <ThemedText style={styles.lead} themeColor="textSecondary">
        {t('notifications.lead')}
      </ThemedText>

      {!pushAvailable ? (
        <View style={[styles.notice, { backgroundColor: theme.featured }]}>
          <ThemedText style={styles.noticeText}>{t('notifications.unavailable')}</ThemedText>
        </View>
      ) : null}

      <View style={[styles.card, { backgroundColor: theme.surface }]}>
        <View style={styles.row}>
          <SymbolView name="bell.badge.fill" tintColor={theme.tint} size={22} />
          <ThemedText style={styles.rowTitle}>{t('notifications.allow')}</ThemedText>
          <Switch value={state.enabled} onValueChange={toggleAll} trackColor={{ true: theme.tint }} />
        </View>
      </View>
      {note ? (
        <ThemedText style={styles.error} themeColor="textSecondary" onPress={() => note === t('notifications.denied') && Linking.openSettings()}>
          {note}
        </ThemedText>
      ) : null}

      <View style={[styles.card, { backgroundColor: theme.surface, opacity: state.enabled ? 1 : 0.5 }]}>
        {TYPES.map(({ key, icon }, i) => (
          <View key={key}>
            {i > 0 ? <View style={[styles.divider, { backgroundColor: theme.border }]} /> : null}
            <View style={styles.row}>
              <SymbolView name={icon} tintColor={theme.text} size={20} />
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText style={styles.rowTitle}>{t(`notifications.types.${key}.title` as TKey)}</ThemedText>
                <ThemedText style={styles.rowSub} themeColor="textSecondary">
                  {t(`notifications.types.${key}.sub` as TKey)}
                </ThemedText>
              </View>
              <Switch value={state.prefs[key]} disabled={!state.enabled} onValueChange={(v) => toggleType(key, v)} trackColor={{ true: theme.tint }} />
            </View>
          </View>
        ))}
      </View>

      {/* Email, separate from phone notifications: works without them, accounts only. */}
      {user ? (
        <View style={[styles.card, { backgroundColor: theme.surface }]}>
          <View style={styles.row}>
            <SymbolView name="envelope" tintColor={theme.text} size={20} />
            <View style={{ flex: 1, gap: 2 }}>
              <ThemedText style={styles.rowTitle}>{t('notifications.newsletter.title')}</ThemedText>
              <ThemedText style={styles.rowSub} themeColor="textSecondary">
                {t('notifications.newsletter.sub')}
              </ThemedText>
            </View>
            <Switch
              value={newsletter ?? true}
              disabled={newsletter === null}
              onValueChange={(v) => {
                setNewsletterState(v);
                setNewsletter(user.id, v).catch(() => setNewsletterState(!v));
              }}
              trackColor={{ true: theme.tint }}
            />
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three + 4, gap: Spacing.three },
  lead: { fontSize: 15, lineHeight: 21 },
  notice: { borderRadius: Radius.lg, padding: Spacing.three },
  noticeText: { fontSize: 14, lineHeight: 20 },
  card: { borderRadius: Radius.xl, paddingHorizontal: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.three },
  rowTitle: { flex: 1, fontSize: 16, lineHeight: 21, fontWeight: 600 },
  rowSub: { fontSize: 13, lineHeight: 18 },
  divider: { height: StyleSheet.hairlineWidth, marginStart: 36 },
  error: { fontSize: 14, lineHeight: 20, paddingHorizontal: Spacing.one },
});
