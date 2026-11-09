import { useEffect, useState } from 'react';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/empty-state';
import { ThemedText } from '@/components/themed-text';
import { App } from '@/constants/app';
import { Brand, CardShadow, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getLang, t, useI18n, type Lang } from '@/i18n';
import { getAppearance, setAppearance, type AppearancePref } from '@/lib/appearance';
import { deleteAccount, signOut, useAuth } from '@/lib/auth';
import { useSaved } from '@/lib/saved';

export default function ProfileScreen() {
  const theme = useTheme();
  const { user, username, profile } = useAuth();
  const { statuses } = useSaved();
  const goingCount = [...statuses.values()].filter((v) => v === 'going').length;

  const confirmDelete = () =>
    Alert.alert(t('profile.deleteTitle'), t('profile.deleteMsg'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('profile.delete'),
        style: 'destructive',
        onPress: () => deleteAccount().catch((e) => Alert.alert(t('profile.deleteFailed'), String(e.message ?? e))),
      },
    ]);

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        <ThemedText style={styles.title}>{t('profile.title')}</ThemedText>

        {user ? (
          <View style={[styles.card, CardShadow, { backgroundColor: theme.surface }]}>
            <View style={styles.identity}>
              <Pressable onPress={() => router.push('/edit-profile')} accessibilityRole="button" accessibilityLabel={t('profile.editProfile')}>
                {profile?.avatar_url ? (
                  <Image source={profile.avatar_url} style={styles.avatar} contentFit="cover" />
                ) : (
                  <LinearGradient colors={[Brand.teal, Brand.tealLight]} style={styles.avatar}>
                    <ThemedText style={styles.avatarText}>{(username ?? user.email ?? '?').charAt(0).toUpperCase()}</ThemedText>
                  </LinearGradient>
                )}
              </Pressable>
              <View style={{ flex: 1 }}>
                <ThemedText style={styles.name} numberOfLines={1}>
                  {username ? `@${username}` : t('profile.addName')}
                </ThemedText>
                <ThemedText style={styles.email} themeColor="textSecondary" numberOfLines={1}>
                  {user.email}
                </ThemedText>
              </View>
            </View>
            <Pressable onPress={() => router.navigate('/saved')} style={[styles.stat, { backgroundColor: theme.backgroundElement }]}>
              <SymbolView name="checkmark.circle.fill" tintColor={theme.tint} size={16} />
              <ThemedText style={styles.statText}>
                {t('profile.stats', { going: goingCount, interested: statuses.size - goingCount })}
              </ThemedText>
              <SymbolView name="chevron.forward" tintColor={theme.textTertiary} size={12} />
            </Pressable>
          </View>
        ) : (
          <View style={[styles.card, CardShadow, { backgroundColor: theme.surface, gap: Spacing.two }]}>
            <ThemedText style={styles.name}>{t('profile.makeItYours')}</ThemedText>
            <ThemedText style={styles.email} themeColor="textSecondary">
              {t('profile.makeItYoursMsg')}
            </ThemedText>
            <PrimaryButton label={t('profile.signInCta')} onPress={() => router.push('/sign-in')} />
          </View>
        )}

        <LanguageToggle />
        <AppearanceToggle />

        {user ? (
          <Group>
            <Row icon="person.crop.circle" label={t('profile.editProfile')} onPress={() => router.push('/edit-profile')} />
          </Group>
        ) : null}

        <Group>
          <Row icon="bell.badge" label={t('profile.notifications')} onPress={() => router.push('/notifications')} />
          <Row icon="megaphone" label={t('profile.cityAlerts')} onPress={() => router.push('/alerts')} />
          <Row icon="plus.bubble" label={t('profile.suggestEvent')} onPress={() => WebBrowser.openBrowserAsync(getLang() === 'ar' ? App.submitUrl.replace('/submit/', '/ar/submit/') : App.submitUrl)} />
          <Row icon="sparkles" label={t('profile.promoteEvent')} onPress={() => WebBrowser.openBrowserAsync(getLang() === 'ar' ? App.promoteUrl.replace('/promote/', '/ar/promote/') : App.promoteUrl)} />
        </Group>

        <Group>
          <Row icon="envelope" label={t('profile.contact')} onPress={() => Linking.openURL(`mailto:${App.contactEmail}`)} />
          <Row icon="hand.raised" label={t('profile.privacy')} onPress={() => Linking.openURL(App.privacyUrl)} />
          <Row icon="doc.text" label={t('profile.terms')} onPress={() => Linking.openURL(App.termsUrl)} />
        </Group>

        {user ? (
          <Group>
            <Row icon="rectangle.portrait.and.arrow.right" label={t('profile.signOut')} onPress={() => signOut()} />
            <Row icon="trash" label={t('profile.deleteAccount')} destructive onPress={confirmDelete} />
          </Group>
        ) : null}

        <ThemedText style={styles.footer} themeColor="textTertiary">
          {App.name} {Constants.expoConfig?.version ?? ''}
        </ThemedText>
      </ScrollView>
    </SafeAreaView>
  );
}

/** English | العربية segmented control. */
function LanguageToggle() {
  const theme = useTheme();
  const { lang, setLang } = useI18n();
  const options: Lang[] = ['en', 'ar'];
  return (
    <View style={[styles.langCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.langLabel}>
        <SymbolView name="globe" tintColor={theme.text} size={18} style={{ width: 24 }} />
        <ThemedText style={styles.rowLabel}>{t('profile.language')}</ThemedText>
      </View>
      <View style={[styles.segment, { backgroundColor: theme.backgroundElement }]}>
        {options.map((o) => (
          <Pressable
            key={o}
            onPress={() => o !== lang && setLang(o)}
            accessibilityRole="button"
            accessibilityState={{ selected: lang === o }}
            style={[styles.segmentItem, lang === o && [styles.segmentActive, { backgroundColor: theme.surface }]]}>
            <ThemedText style={[styles.segmentText, { color: lang === o ? theme.text : theme.textSecondary }]}>
              {o === 'en' ? 'English' : 'العربية'}
            </ThemedText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Match system | Light | Dark. */
function AppearanceToggle() {
  const theme = useTheme();
  const [pref, setPref] = useState<AppearancePref>('system');
  useEffect(() => {
    getAppearance().then(setPref);
  }, []);
  const options: { key: AppearancePref; label: string }[] = [
    { key: 'system', label: t('profile.appearanceSystem') },
    { key: 'light', label: t('profile.appearanceLight') },
    { key: 'dark', label: t('profile.appearanceDark') },
  ];
  return (
    <View style={[styles.langCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.langLabel}>
        <SymbolView name="circle.lefthalf.filled" tintColor={theme.text} size={18} style={{ width: 24 }} />
        <ThemedText style={styles.rowLabel}>{t('profile.appearance')}</ThemedText>
      </View>
      <View style={[styles.segment, { backgroundColor: theme.backgroundElement }]}>
        {options.map((o) => (
          <Pressable
            key={o.key}
            onPress={() => {
              setPref(o.key);
              setAppearance(o.key);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: pref === o.key }}
            style={[styles.segmentItem, pref === o.key && [styles.segmentActive, { backgroundColor: theme.surface }]]}>
            <ThemedText style={[styles.segmentText, { color: pref === o.key ? theme.text : theme.textSecondary }]}>{o.label}</ThemedText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Group({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  return <View style={[styles.group, { backgroundColor: theme.surface, borderColor: theme.border }]}>{children}</View>;
}

function Row({ icon, label, onPress, destructive }: { icon: SFSymbol; label: string; onPress: () => void; destructive?: boolean }) {
  const theme = useTheme();
  const color = destructive ? theme.danger : theme.text;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.backgroundElement }]}>
      <SymbolView name={icon} tintColor={color} size={18} style={{ width: 24 }} />
      <ThemedText style={[styles.rowLabel, { color }]}>{label}</ThemedText>
      {!destructive ? <SymbolView name="chevron.forward" tintColor={theme.textTertiary} size={12} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.three, gap: Spacing.four, paddingBottom: Spacing.six },
  title: { fontSize: 34, lineHeight: 40, fontWeight: 800, letterSpacing: -0.8, marginTop: Spacing.two },
  card: { borderRadius: Radius.xl, padding: Spacing.four - 4, gap: Spacing.three },
  identity: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  avatar: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 26, lineHeight: 32, fontWeight: 800 },
  name: { fontSize: 22, lineHeight: 28, fontWeight: 800, letterSpacing: -0.3 },
  email: { fontSize: 15, lineHeight: 21 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: Radius.md, padding: Spacing.three },
  statText: { flex: 1, fontSize: 15, fontWeight: 600 },
  group: { borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.three, paddingVertical: 15 },
  rowLabel: { flex: 1, fontSize: 16, fontWeight: 500 },
  footer: { textAlign: 'center', fontSize: 12, lineHeight: 17 },
  langCard: { borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.three },
  langLabel: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  segment: { flexDirection: 'row', borderRadius: Radius.md, padding: 3 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: Radius.sm + 1 },
  segmentActive: { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  segmentText: { fontSize: 15, fontWeight: 700, textAlign: 'center' },
});
