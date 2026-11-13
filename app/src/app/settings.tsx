/**
 * Settings (docs/v2-spec 03 Me): language, appearance (Light, Dark, System), notifications per type and channel,
 * privacy (friends going, private RSVPs, blocked people), account (sign out, delete), help and legal.
 */
import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import type { ReactNode } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { Text } from '@/components/themed-text';
import { App } from '@/constants/app';
import { Radius, Spacing } from '@/constants/theme';
import { getLang, t, useI18n, type Lang } from '@/i18n';
import { deleteAccount, savePreferences, signOut, useAuth } from '@/lib/auth';
import { getRsvpPrivateDefault, setRsvpPrivateDefault } from '@/lib/saved';
import { useSeason, useTheme } from '@/lib/theme';
import { attempt, friendlyError } from '@/lib/failure';
import { useEffect, useState } from 'react';

export default function SettingsScreen() {
  const p = useTheme();
  const { lang, setLang } = useI18n();
  const { pref, setPref } = useSeason();
  const { user, profile, refreshProfile } = useAuth();
  const [privateDefault, setPrivateDefault] = useState(false);
  useEffect(() => {
    getRsvpPrivateDefault().then(setPrivateDefault);
  }, []);

  const changeLang = (l: Lang) => {
    if (l === lang) return;
    if (user) savePreferences({ locale: l }).catch(() => {});
    setLang(l);
  };
  const confirmDelete = () =>
    Alert.alert(t('settings.deleteTitle'), t('settings.deleteMsg'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('settings.delete'),
        style: 'destructive',
        onPress: () => deleteAccount().catch((e) => Alert.alert(t('settings.deleteFailed'), friendlyError(e))),
      },
    ]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: p.bg }} contentContainerStyle={{ padding: Spacing.gutter, gap: 22, paddingBottom: Spacing.six }} contentInsetAdjustmentBehavior="automatic">
      <Group title={t('settings.language')}>
        <Segment options={[{ key: 'en', label: 'English' }, { key: 'ar', label: 'العربية' }]} value={lang} onChange={(v) => changeLang(v as Lang)} />
      </Group>

      <Group title={t('settings.appearance')}>
        <Segment
          options={[
            { key: 'light', label: t('settings.light') },
            { key: 'dark', label: t('settings.dark') },
            { key: 'system', label: t('settings.system') },
          ]}
          value={pref}
          onChange={(v) => setPref(v as 'light' | 'dark' | 'system')}
        />
      </Group>

      <Group>
        <Row icon="bell.badge" label={t('settings.notifications')} onPress={() => router.push('/notifications')} />
      </Group>

      {user ? (
        <Group title={t('settings.privacy')}>
          <ToggleRow
            label={t('settings.hideFromFriendsGoing')}
            sub={t('settings.hideFromFriendsGoingSub')}
            value={!!profile?.hide_from_friends_going}
            onChange={(v) => void attempt(savePreferences({ hide_from_friends_going: v })).then(refreshProfile)}
          />
          <ToggleRow
            label={t('settings.rsvpPrivateDefault')}
            value={privateDefault}
            onChange={(v) => {
              setPrivateDefault(v);
              setRsvpPrivateDefault(v);
            }}
          />
          <ToggleRow
            label={t('settings.leaderboard')}
            sub={t('settings.leaderboardSub')}
            value={!profile?.leaderboard_opt_out}
            onChange={(v) => void attempt(savePreferences({ leaderboard_opt_out: !v })).then(refreshProfile)}
          />
          <Row icon="person.2" label={t('settings.friends')} onPress={() => router.push('/friends')} />
          <Row icon="hand.raised" label={t('settings.blockedPeople')} onPress={() => router.push('/blocked')} last />
        </Group>
      ) : null}

      <Group title={t('settings.support')}>
        <Row icon="plus.bubble" label={t('settings.suggestEvent')} onPress={() => WebBrowser.openBrowserAsync(getLang() === 'ar' ? App.submitUrl.replace('/submit/', '/ar/submit/') : App.submitUrl)} />
        <Row icon="envelope" label={t('settings.contact')} onPress={() => Linking.openURL(`mailto:${App.contactEmail}`)} />
        <Row icon="hand.raised" label={t('settings.privacyPolicy')} onPress={() => Linking.openURL(App.privacyUrl)} />
        <Row icon="doc.text" label={t('settings.terms')} onPress={() => Linking.openURL(App.termsUrl)} last />
      </Group>

      {user ? (
        <Group title={t('settings.account')}>
          <Row icon="person.crop.circle" label={t('me.editProfile')} onPress={() => router.push('/edit-profile')} />
          <Row
            icon="rectangle.portrait.and.arrow.right"
            label={t('settings.signOut')}
            onPress={() =>
              Alert.alert(t('settings.signOutConfirm'), undefined, [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('settings.signOut'), style: 'destructive', onPress: () => void signOut() },
              ])
            }
          />
          <Row icon="trash" label={t('settings.deleteAccount')} destructive onPress={confirmDelete} last />
        </Group>
      ) : null}

      <Text variant="caption" color="nav" style={{ textAlign: 'center' }}>
        {App.name} · {t('settings.version', { v: Constants.expoConfig?.version ?? '' })}
      </Text>
    </ScrollView>
  );
}

function Group({ title, children }: { title?: string; children: ReactNode }) {
  const p = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {title ? (
        <Text variant="eyebrow" color="muted">
          {title.toLocaleUpperCase()}
        </Text>
      ) : null}
      <View style={[styles.group, { backgroundColor: p.card, borderColor: p.line }]}>{children}</View>
    </View>
  );
}

function Segment({ options, value, onChange }: { options: { key: string; label: string }[]; value: string; onChange: (k: string) => void }) {
  const p = useTheme();
  return (
    <View style={[styles.segment, { backgroundColor: p.chip }]} accessibilityRole="radiogroup">
      {options.map((o) => (
        <Pressable
          key={o.key}
          onPress={() => onChange(o.key)}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === o.key }}
          style={[styles.segmentItem, value === o.key && { backgroundColor: p.card }]}>
          <Text variant="smallStrong" style={{ color: value === o.key ? p.text : p.muted }}>
            {o.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function Row({ icon, label, onPress, destructive, last }: { icon: SFSymbol; label: string; onPress: () => void; destructive?: boolean; last?: boolean }) {
  const p = useTheme();
  const color = destructive ? p.danger : p.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, !last && { borderBottomWidth: 1, borderBottomColor: p.line }, pressed && { backgroundColor: p.chip }]}>
      <SymbolView name={icon} tintColor={color} size={18} style={{ width: 24 }} />
      <Text variant="body" style={{ flex: 1, color }}>
        {label}
      </Text>
      {!destructive ? <SymbolView name="chevron.forward" tintColor={p.nav} size={12} /> : null}
    </Pressable>
  );
}

function ToggleRow({ label, sub, value, onChange }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  const p = useTheme();
  return (
    <View style={[styles.row, { borderBottomWidth: 1, borderBottomColor: p.line }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body">{label}</Text>
        {sub ? (
          <Text variant="caption" color="muted">
            {sub}
          </Text>
        ) : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: p.accent }} accessibilityLabel={label} />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { borderRadius: Radius.card, borderWidth: 1, overflow: 'hidden' },
  segment: { flexDirection: 'row', margin: 12, padding: 3, borderRadius: 12 },
  segmentItem: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 56, paddingVertical: 10 },
});
