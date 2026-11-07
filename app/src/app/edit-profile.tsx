import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';

import { Avatar } from '@/components/avatar-stack';

import { PrimaryButton } from '@/components/empty-state';
import { ThemedText } from '@/components/themed-text';
import { SymbolView } from 'expo-symbols';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getLang, t } from '@/i18n';
import { updateMyProfile, useAuth } from '@/lib/auth';
import { pickProfilePhoto, removeProfilePhoto } from '@/lib/avatar';

export default function EditProfileScreen() {
  const theme = useTheme();
  const { user, profile, refreshProfile } = useAuth();
  // Split on any run of spaces, so a double space never leaves Last name starting with a blank.
  const parts = profile?.display_name?.trim().split(/\s+/) ?? [];
  const [first, setFirst] = useState(parts[0] ?? '');
  const [last, setLast] = useState(parts.slice(1).join(' '));
  const [visible, setVisible] = useState(profile?.show_attendance ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const name = `${first.trim()} ${last.trim()}`.trim();
  const [photoBusy, setPhotoBusy] = useState(false);

  // The photo saves on its own, right away (no need to tap Save).
  const changePhoto = async (remove = false) => {
    if (!user) return;
    setPhotoBusy(true);
    try {
      if (remove) await removeProfilePhoto(user.id);
      else if (!(await pickProfilePhoto(user.id))) return;
      await refreshProfile();
    } catch (e) {
      Alert.alert(t('editProfile.photoFailed'), e instanceof Error ? e.message : String(e));
    } finally {
      setPhotoBusy(false);
    }
  };

  const save = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      await updateMyProfile(user.id, { display_name: name, show_attendance: visible });
      await refreshProfile();
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = [
    styles.input,
    { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text, textAlign: getLang() === 'ar' ? ('right' as const) : ('left' as const) },
  ];

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ThemedText style={styles.label} themeColor="textSecondary">
        {t('editProfile.photoLabel')}
      </ThemedText>
      <View style={styles.photoRow}>
        <Pressable onPress={() => changePhoto()} disabled={photoBusy} accessibilityRole="button" accessibilityLabel={profile?.avatar_url ? t('editProfile.changePhoto') : t('editProfile.addPhoto')}>
          <Avatar person={{ name: name || '?', avatar_url: profile?.avatar_url ?? null }} size={84} />
          <View style={[styles.photoBadge, { backgroundColor: theme.tint, borderColor: theme.background }]}>
            {photoBusy ? <ActivityIndicator color={theme.onTint} size="small" /> : <SymbolView name="camera.fill" tintColor={theme.onTint} size={14} />}
          </View>
        </Pressable>
        <View style={{ flex: 1, gap: Spacing.two }}>
          <Pressable onPress={() => changePhoto()} disabled={photoBusy} hitSlop={6}>
            <ThemedText style={[styles.photoAction, { color: theme.tint }]}>{profile?.avatar_url ? t('editProfile.changePhoto') : t('editProfile.addPhoto')}</ThemedText>
          </Pressable>
          {profile?.avatar_url ? (
            <Pressable onPress={() => changePhoto(true)} disabled={photoBusy} hitSlop={6}>
              <ThemedText style={[styles.photoAction, { color: theme.danger }]}>{t('editProfile.removePhoto')}</ThemedText>
            </Pressable>
          ) : null}
          <ThemedText style={styles.hint} themeColor="textSecondary">
            {t('editProfile.photoHint')}
          </ThemedText>
        </View>
      </View>

      <ThemedText style={styles.label} themeColor="textSecondary">
        {t('editProfile.nameLabel')}
      </ThemedText>
      <TextInput value={first} onChangeText={setFirst} placeholder={t('signIn.firstName')} placeholderTextColor={theme.textTertiary} textContentType="givenName" style={inputStyle} />
      <TextInput value={last} onChangeText={setLast} placeholder={t('signIn.lastName')} placeholderTextColor={theme.textTertiary} textContentType="familyName" style={inputStyle} />
      <ThemedText style={styles.hint} themeColor="textSecondary">
        {t('editProfile.preview', { name: `${first.trim() || t('signIn.firstName')}${last.trim() ? ` ${last.trim().charAt(0).toUpperCase()}.` : ''}` })}
      </ThemedText>

      <View style={[styles.switchRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={{ flex: 1 }}>
          <ThemedText style={styles.switchTitle}>{t('editProfile.showMe')}</ThemedText>
          <ThemedText style={styles.hint} themeColor="textSecondary">
            {t('editProfile.showMeHint')}
          </ThemedText>
        </View>
        <Switch value={visible} onValueChange={setVisible} trackColor={{ true: theme.tint }} />
      </View>

      {error ? <ThemedText style={{ color: theme.danger }}>{error}</ThemedText> : null}
      <PrimaryButton label={busy ? t('common.saving') : t('common.save')} onPress={save} disabled={busy || !first.trim()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  label: { fontSize: 12, fontWeight: 700, letterSpacing: 0.8, marginTop: Spacing.two },
  // letterSpacing 0 on purpose: iOS can keep a text box's earlier spacing unless it's set.
  input: { borderWidth: 1, borderRadius: Radius.lg, paddingHorizontal: Spacing.three, paddingVertical: 14, fontSize: 17, letterSpacing: 0 },
  hint: { fontSize: 13, lineHeight: 18 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three, marginTop: Spacing.two },
  switchTitle: { fontSize: 16, fontWeight: 600, marginBottom: 2 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  photoBadge: { position: 'absolute', end: -2, bottom: -2, width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  photoAction: { fontSize: 16, fontWeight: 700 },
});
