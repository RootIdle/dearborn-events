/**
 * New post for the Circle, a Moment (with a photo, gone after 24 hours), or an event wall post (?event=...).
 * Blocked words are refused by the server with a friendly message.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { SymbolView } from 'expo-symbols';
import { Text } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { fontFamilyFor } from '@/constants/fonts';
import { Radius, Spacing } from '@/constants/theme';
import { t, useI18n } from '@/i18n';
import { pickMomentPhoto } from '@/lib/avatar';
import { createPost, uploadMoment } from '@/lib/social';
import { useTheme } from '@/lib/theme';

export default function Compose() {
  const p = useTheme();
  const { isRTL } = useI18n();
  const { event, moment } = useLocalSearchParams<{ event?: string; moment?: string }>();
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (source: 'camera' | 'library') => {
    const b64 = await pickMomentPhoto(source).catch(() => null);
    if (b64) setPhoto(b64);
  };
  const send = async () => {
    setBusy(true);
    try {
      const media = photo ? await uploadMoment(photo) : null;
      await createPost(event ? 'event_wall' : media ? 'moment' : 'circle', body, event ?? null, media);
      router.back();
    } catch (e) {
      Alert.alert(t('states.loadError'), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: p.bg }}>
      <Stack.Screen options={{ title: event ? t('ev.wall') : moment || photo ? t('circle.composeTitleMoment') : t('circle.composeTitlePost') }} />
      <ScrollView contentContainerStyle={{ padding: Spacing.gutter, gap: 14 }} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
        <View style={[styles.audience, { backgroundColor: p.chip }]}>
          <SymbolView name="lock.fill" tintColor={p.muted} size={13} />
          <Text variant="small" color="soft" style={{ flex: 1 }}>
            {event ? t('ev.wallAttendees') : moment || photo ? `${t('circle.composeAudience')} ${t('circle.composeMomentNote')}` : t('circle.composeAudience')}
          </Text>
        </View>
        <TextInput
          value={body}
          onChangeText={setBody}
          placeholder={t('circle.postPlaceholder')}
          placeholderTextColor={p.nav}
          multiline
          maxLength={1000}
          autoFocus={!moment}
          accessibilityLabel={t('circle.postPlaceholder')}
          style={[styles.input, { backgroundColor: p.card, borderColor: p.line, color: p.text, textAlign: isRTL ? 'right' : 'left', fontFamily: fontFamilyFor(400, isRTL) }]}
        />
        {photo ? <Image source={{ uri: `data:image/jpeg;base64,${photo}` }} style={styles.photo} contentFit="cover" /> : null}
        {!event ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label={t('circle.camera')} icon="camera" variant="ghost" onPress={() => pick('camera')} style={{ flex: 1 }} />
            <Button label={t('circle.library')} icon="photo" variant="ghost" onPress={() => pick('library')} style={{ flex: 1 }} />
          </View>
        ) : null}
        {photo ? (
          <Text variant="caption" color="muted">
            {t('circle.momentHint')}
          </Text>
        ) : null}
        <Button label={t('circle.newPost')} onPress={send} loading={busy} disabled={moment ? !photo : !body.trim() && !photo} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  audience: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12 },
  input: { minHeight: 120, borderRadius: Radius.lg, borderWidth: 1, padding: 16, fontSize: 17, textAlignVertical: 'top' },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: Radius.lg },
});
