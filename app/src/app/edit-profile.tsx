import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { Avatar } from '@/components/avatar-stack';

import { PrimaryButton } from '@/components/empty-state';
import { ThemedText } from '@/components/themed-text';
import { UsernameField, useUsernameCheck } from '@/components/username-field';
import { SymbolView } from 'expo-symbols';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { updateMyProfile, useAuth } from '@/lib/auth';
import { saveUsername } from '@/lib/username';
import { friendlyError } from '@/lib/failure';
import { useConfirmLeave } from '@/hooks/use-confirm-leave';
import { pickPhoto, removeProfilePhoto, uploadProfilePhoto, type Crop, type PickedPhoto } from '@/lib/avatar';
import { PhotoCropper } from '@/components/photo-cropper';

export default function EditProfileScreen() {
  const theme = useTheme();
  const { user, profile, refreshProfile } = useAuth();
  const [username, setUsername] = useState(profile?.username ?? '');
  const check = useUsernameCheck(username, profile?.username);
  const [visible, setVisible] = useState(profile?.show_attendance ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [photoBusy, setPhotoBusy] = useState(false);
  // A picked photo waiting to be framed in the circle.
  const [framing, setFraming] = useState<PickedPhoto | null>(null);

  // The photo saves on its own, right away (no need to tap Save).
  const changePhoto = async (remove = false) => {
    if (!user) return;
    setPhotoBusy(true);
    try {
      if (remove) {
        await removeProfilePhoto(user.id);
        await refreshProfile();
      } else {
        const picked = await pickPhoto();
        if (picked) setFraming(picked);
      }
    } catch (e) {
      Alert.alert(t('editProfile.photoFailed'), friendlyError(e));
    } finally {
      setPhotoBusy(false);
    }
  };

  // Framed: cut out exactly what was in the circle, upload it, and show it.
  const saveFramed = async (crop: Crop) => {
    if (!user || !framing) return;
    try {
      await uploadProfilePhoto(user.id, framing, crop);
      setFraming(null);
      await refreshProfile();
    } catch (e) {
      Alert.alert(t('editProfile.photoFailed'), friendlyError(e));
    }
  };

  const allowLeave = useConfirmLeave(username !== (profile?.username ?? '') || visible !== (profile?.show_attendance ?? true));
  const save = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      if (username !== profile?.username) await saveUsername(username);
      await updateMyProfile(user.id, { show_attendance: visible });
      await refreshProfile();
      allowLeave();
      router.back();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <PhotoCropper photo={framing} onCancel={() => setFraming(null)} onSave={saveFramed} />
      <ThemedText style={styles.label} themeColor="textSecondary">
        {t('editProfile.photoLabel')}
      </ThemedText>
      <View style={styles.photoRow}>
        <Pressable onPress={() => changePhoto()} disabled={photoBusy} accessibilityRole="button" accessibilityLabel={profile?.avatar_url ? t('editProfile.changePhoto') : t('editProfile.addPhoto')}>
          <Avatar person={{ name: username || '?', avatar_url: profile?.avatar_url ?? null }} size={84} />
          <View style={[styles.photoBadge, { backgroundColor: theme.tint, borderColor: theme.background }]}>
            {photoBusy ? <ActivityIndicator color={theme.onTint} size="small" /> : <SymbolView name="camera.fill" tintColor={theme.onTint} size={14} />}
          </View>
        </Pressable>
        <View style={{ flex: 1, gap: Spacing.two }}>
          <Pressable onPress={() => changePhoto()} disabled={photoBusy} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
            <ThemedText style={[styles.photoAction, { color: theme.tint }]}>{profile?.avatar_url ? t('editProfile.changePhoto') : t('editProfile.addPhoto')}</ThemedText>
          </Pressable>
          {profile?.avatar_url ? (
            <Pressable onPress={() => changePhoto(true)} disabled={photoBusy} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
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
      <UsernameField value={username} onChange={setUsername} check={check} />
      <ThemedText style={styles.hint} themeColor="textSecondary">
        {t('editProfile.preview', { name: username || t('username.placeholder') })}
      </ThemedText>

      <View style={[styles.switchRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={{ flex: 1 }}>
          <ThemedText style={styles.switchTitle}>{t('editProfile.showMe')}</ThemedText>
          <ThemedText style={styles.hint} themeColor="textSecondary">
            {t('editProfile.showMeHint')}
          </ThemedText>
        </View>
        <Switch value={visible} onValueChange={setVisible} trackColor={{ true: theme.tint }} accessibilityLabel={t('editProfile.showMe')} />
      </View>

      {error ? <ThemedText style={{ color: theme.danger }}>{error}</ThemedText> : null}
      <PrimaryButton label={busy ? t('common.saving') : t('common.save')} onPress={save} disabled={busy || !check.ok} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  label: { fontSize: 12, fontWeight: 700, letterSpacing: 0.8, marginTop: Spacing.two },
  hint: { fontSize: 13, lineHeight: 18 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three, marginTop: Spacing.two },
  switchTitle: { fontSize: 16, fontWeight: 600, marginBottom: 2 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  photoBadge: { position: 'absolute', end: -2, bottom: -2, width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  photoAction: { fontSize: 16, fontWeight: 700 },
});
