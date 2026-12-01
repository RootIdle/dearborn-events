/**
 * Activity (docs/v2-spec 03, Notifications.dc.html): every notification, pushed or held back by caps and quiet
 * hours, newest first. Each row opens the exact screen it's about. City alerts sit on top while they're current.
 */
import { router, useFocusEffect } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useCallback } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/themed-text';
import { Skeleton, StateMessage } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { getLang, t } from '@/i18n';
import { activityText, getActivity, markAllRead, type ActivityRow } from '@/lib/activity-feed';
import { alertTitle, alertWhen, getActiveAlerts } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dayKey, formatDayHeading, formatTime } from '@/lib/dates';
import { openLink } from '@/lib/links';
import { useTheme } from '@/lib/theme';

const ICON: Record<string, SFSymbol> = {
  friend_request: 'person.badge.plus',
  friend_accepted: 'person.2.fill',
  friends_going: 'person.3.fill',
  plan_invite: 'envelope.open.fill',
  plan_joined: 'hand.thumbsup.fill',
  plan_locked: 'lock.fill',
  vote_closing: 'clock.fill',
  stamp_earned: 'seal.fill',
  reminder: 'alarm.fill',
  event_changed: 'exclamationmark.circle.fill',
  event_cancelled: 'xmark.octagon.fill',
};

export default function ActivityScreen() {
  const p = useTheme();
  const { user } = useAuth();
  const { data, loading, error, refreshing, refresh } = useAsync(async () => {
    const [rows, alerts] = await Promise.all([getActivity(), getActiveAlerts().catch(() => [])]);
    return { rows, alerts };
  }, [user?.id ?? null, getLang()]);

  // Opening the list counts as reading it.
  useFocusEffect(
    useCallback(() => {
      if (user) markAllRead();
    }, [user]),
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: p.bg }}
      contentContainerStyle={{ padding: Spacing.gutter, gap: 10, paddingBottom: Spacing.six }}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.muted} />}>
      {data?.alerts.length ? (
        <View style={{ gap: 8, marginBottom: 8 }}>
          <Text variant="eyebrow" color="muted">
            {t('activity.cityAlerts').toLocaleUpperCase()}
          </Text>
          {data.alerts.map((a) => (
            <View key={a.id} style={[styles.row, { backgroundColor: p.card, borderColor: a.priority === 'high' || a.priority === 'urgent' ? p.danger : p.line }]}>
              <View style={[styles.icon, { backgroundColor: p.chip }]}>
                <SymbolView name="megaphone.fill" tintColor={p.accentText} size={16} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="smallStrong">{alertTitle(a)}</Text>
                {alertWhen(a) ? (
                  <Text variant="caption" color="muted">
                    {alertWhen(a)}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {!user ? (
        <StateMessage title={t('me.signInTitle')} body={t('me.signInSub')} action={t('me.signIn')} onAction={() => router.push('/sign-in')} icon="bell" />
      ) : loading && !data ? (
        [0, 1, 2, 3].map((i) => <Skeleton key={i} height={68} />)
      ) : error && !data ? (
        <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={refresh} icon="wifi.exclamationmark" />
      ) : !data?.rows.length ? (
        <StateMessage title={t('activity.empty')} icon="bell" />
      ) : (
        <>
          {data.rows.map((a, i) => {
            const heading = i === 0 || dayKey(a.created_at) !== dayKey(data.rows[i - 1].created_at) ? formatDayHeading(a.created_at) : null;
            return (
              <View key={a.id} style={{ gap: 8 }}>
                {heading ? (
                  <Text variant="eyebrow" color="muted" style={{ marginTop: i ? 10 : 0 }}>
                    {heading.toLocaleUpperCase()}
                  </Text>
                ) : null}
                <Row a={a} />
              </View>
            );
          })}
        </>
      )}
    </ScrollView>
  );
}

function Row({ a }: { a: ActivityRow }) {
  const p = useTheme();
  const text = activityText(a);
  return (
    <Pressable
      onPress={() => openLink(a.link)}
      accessibilityRole="button"
      accessibilityLabel={[a.read_at ? null : t('activity.unread'), text.title, text.body, formatTime(a.created_at)].filter(Boolean).join('. ')}
      style={({ pressed }) => [styles.row, { backgroundColor: p.card, borderColor: p.line, opacity: pressed ? 0.85 : 1 }]}>
      <View style={[styles.icon, { backgroundColor: a.read_at ? p.chip : p.accent }]}>
        <SymbolView name={ICON[a.type] ?? 'bell.fill'} tintColor={a.read_at ? p.text : p.onAccent} size={16} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="smallStrong">{text.title}</Text>
        {text.body ? (
          <Text variant="caption" color="muted" numberOfLines={2}>
            {text.body}
          </Text>
        ) : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 6 }}>
        <Text variant="caption" color="nav">
          {formatTime(a.created_at)}
        </Text>
        {a.read_at ? null : (
          <Text variant="caption" color="accentText" style={{ fontWeight: 700 }}>
            {t('activity.unread')}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: Radius.card, borderWidth: 1, minHeight: 64 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
