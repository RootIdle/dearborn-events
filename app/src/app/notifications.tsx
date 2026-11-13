/**
 * Notification settings (docs/v2-spec 03): each type by push and by email. Changes and cancellations are always
 * on. Caps and quiet hours are explained in one line; the OS permission is asked only when turning push on.
 */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { Text } from '@/components/themed-text';
import { Button, Card } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { t } from '@/i18n';
import { savePreferences, useAuth } from '@/lib/auth';
import {
  disableNotifications,
  enableNotifications,
  getNotifyState,
  NOTIFY_TYPES,
  pushAvailable,
  typePrefs,
  updatePrefs,
  type Channels,
  type NotifyState,
  type NotifyType,
} from '@/lib/notifications';
import { useTheme } from '@/lib/theme';
import { attempt } from '@/lib/failure';

const LABEL: Record<NotifyType, [string, string]> = {
  plan: ['notif.plan', 'notif.planSub'],
  friends_going: ['notif.friendsGoing', 'notif.friendsGoingSub'],
  reminder: ['notif.reminder', 'notif.reminderSub'],
  changed: ['notif.changed', 'notif.changedSub'],
  organizer: ['notif.organizer', 'notif.organizerSub'],
  weekly: ['notif.weekly', 'notif.weeklySub'],
  season: ['notif.season', 'notif.seasonSub'],
  followed: ['notif.followed', 'notif.followedSub'],
};

export default function NotificationSettings() {
  const p = useTheme();
  const { user, profile, refreshProfile } = useAuth();
  const [device, setDevice] = useState<NotifyState | null>(null);
  // Local edits until the profile refreshes with them.
  const [edited, setPrefs] = useState<ReturnType<typeof typePrefs> | null>(null);
  const prefs = edited ?? typePrefs(profile?.notif_prefs);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    getNotifyState().then(setDevice);
  }, []);

  const setType = (k: NotifyType, ch: keyof Channels, v: boolean) => {
    const next = { ...prefs, [k]: { ...prefs[k], [ch]: v } };
    setPrefs(next);
    if (user) savePreferences({ notif_prefs: next }).then(() => refreshProfile()).catch(() => setPrefs(prefs));
    // The device keeps the older switches in step for the 1.0 sender (reminders, new events).
    if (device && ch === 'push') {
      const legacy = { ...device.prefs, reminders: next.reminder.push, new_events: next.followed.push };
      setDevice({ ...device, prefs: legacy });
      updatePrefs(legacy);
    }
  };

  const turnOn = async () => {
    const r = await enableNotifications();
    if (r === 'denied') setDenied(true);
    setDevice(await getNotifyState());
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: p.bg }} contentContainerStyle={{ padding: Spacing.gutter, gap: 16, paddingBottom: Spacing.six }} contentInsetAdjustmentBehavior="automatic">
      <Text variant="small" color="muted">
        {t('notif.intro')}
      </Text>

      {!pushAvailable ? (
        <Card>
          <Text variant="small" color="muted">
            {t('notif.expoGo')}
          </Text>
        </Card>
      ) : device && !device.enabled ? (
        <Card style={{ gap: 12 }}>
          {denied ? (
            <>
              <Text variant="small">{t('notif.off')}</Text>
              <Button label={t('notif.openSettings')} variant="ghost" onPress={() => Linking.openSettings()} />
            </>
          ) : (
            <Button label={t('notif.turnOn')} icon="bell.badge" onPress={turnOn} />
          )}
        </Card>
      ) : null}

      <Card padded={false}>
        <View style={[styles.head, { borderBottomColor: p.line }]}>
          <View style={{ flex: 1 }} />
          <Text variant="caption" color="muted" style={styles.col}>
            {t('notif.push')}
          </Text>
          {user ? (
            <Text variant="caption" color="muted" style={styles.col}>
              {t('notif.email')}
            </Text>
          ) : null}
        </View>
        {NOTIFY_TYPES.map((k, i) => (
          <View key={k} style={[styles.row, i < NOTIFY_TYPES.length - 1 && { borderBottomWidth: 1, borderBottomColor: p.line }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong">{t(LABEL[k][0] as never)}</Text>
              <Text variant="caption" color="muted">
                {t(LABEL[k][1] as never)}
              </Text>
            </View>
            <View style={styles.col}>
              <Switch
                value={prefs[k].push && (device?.enabled ?? false)}
                disabled={k === 'changed' || !device?.enabled}
                onValueChange={(v) => setType(k, 'push', v)}
                trackColor={{ true: p.accent }}
                accessibilityLabel={`${t(LABEL[k][0] as never)}, ${t('notif.push')}`}
              />
            </View>
            {user ? (
              <View style={styles.col}>
                <Switch
                  value={prefs[k].email}
                  disabled={k === 'changed'}
                  onValueChange={(v) => setType(k, 'email', v)}
                  trackColor={{ true: p.accent }}
                  accessibilityLabel={`${t(LABEL[k][0] as never)}, ${t('notif.email')}`}
                />
              </View>
            ) : null}
          </View>
        ))}
      </Card>

      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong">{t('notif.cityAlerts')}</Text>
          <Text variant="caption" color="muted">
            {t('notif.cityAlertsSub')}
          </Text>
        </View>
        <Switch
          value={!!device?.enabled && !!device.prefs.city_alerts}
          disabled={!device?.enabled}
          onValueChange={(v) => {
            if (!device) return;
            const next = { ...device.prefs, city_alerts: v };
            setDevice({ ...device, prefs: next });
            updatePrefs(next);
          }}
          trackColor={{ true: p.accent }}
          accessibilityLabel={t('notif.cityAlerts')}
        />
      </Card>

      {device?.enabled ? <Button label={t('notif.turnOff')} variant="danger" onPress={() => void attempt(disableNotifications()).then(() => getNotifyState().then(setDevice))} /> : null}
      {!user ? <Button label={t('me.signIn')} variant="ghost" onPress={() => router.push('/sign-in')} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 10, borderBottomWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 12, minHeight: 64 },
  col: { width: 58, alignItems: 'center', textAlign: 'center' },
});
